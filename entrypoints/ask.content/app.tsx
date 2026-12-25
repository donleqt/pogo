import { cn } from "cn";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { browser } from "wxt/browser";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { PageRequest, WorkerRequest } from "@/lib/ask";
import type { PullRequest } from "@/lib/page-context";
import { readDiffPage, readPage, selectAgain } from "@/lib/page-context";
import type { Question } from "@/lib/question-list";
import { getRoom, getWaiting, isFull } from "@/lib/question-list";
import { AskBox, AskButton, nameDraft } from "./ask-box";
import { Host } from "./host";
import { QuestionBar } from "./question-bar";
import { QuestionCard } from "./question-card";
import { useAnswer } from "./use-answer";
import { useNewQuestion } from "./use-new-question";
import { BAR, usePlacement } from "./use-placement";
import { useQuestions } from "./use-questions";
import { useShortcut } from "./use-shortcut";

const STATUS = {
  failed: "T3 Code did not open",
  opened: "Opened in T3 Code",
};

interface Props {
  /** Makes an element for a card or the bar. */
  createHost: () => HTMLElement;
  ctx: ContentScriptContext;
  /** The element the button and the box are drawn in. */
  host: HTMLElement;
  shortcut: string | undefined;
}

/** Everything for one pull request: the button next to the pointer, the box under the last line, the listed questions and their bar. */
const PullRequestQuestions = ({
  createHost,
  ctx,
  host,
  page,
  shortcut,
}: Props & { page: PullRequest }) => {
  /** A listed question with the text it is getting. Its box covers the one for a new question. */
  const [editing, setEditing] = useState<Question | null>(null);
  const isBusy = useRef<boolean>(false);
  const questions = useQuestions(ctx, page);
  const { change, list, places } = questions;
  const agent = useAnswer(page, list);
  const { elements, focusNext, isDark, typing, ...placement } =
    usePlacement(host);

  /** Closes the box of a saved question. Says no when the user typed on, or went on to another question. */
  const leaveEdit = useEffectEvent((saved: Question | null) => {
    if (editing === saved) {
      setEditing(null);
    }
    return editing === saved || editing === null;
  });

  /** Closes the box of a listed question and keeps its text. An empty one keeps the old text. Resolves to false when that does not work. */
  const closeEdit = async () =>
    (!editing?.text.trim() ||
      list.questions.some(
        ({ id, text }) => id === editing.id && text === editing.text.trim()
      ) ||
      (await questions.put("edit", editing))) &&
    leaveEdit(editing);

  const { findButtonSpot, isPressing, selection, spot, step, ...asking } =
    useNewQuestion({
      ctx,
      isEditing: editing !== null,
      onSelect: () => {
        if (editing) {
          closeEdit();
        }
      },
      onUpdate: () => {
        questions.check();
        place();
      },
      page,
      questions,
    });

  const place = useEffectEvent(() => {
    placement.place({
      box:
        (editing && {
          at: places?.[editing.id] === "here" ? "last" : "top",
          selection: editing.about,
        }) ??
        (selection && {
          at: step === "button" && spot ? spot.end : "last",
          selection,
        }),
      list,
      marked: step === "button" ? null : selection,
      places,
    });
    const button = host.shadowRoot?.querySelector("button");
    if (step === "button" && !editing && button && host.isConnected) {
      findButtonSpot(button);
    }
  });
  useLayoutEffect(() => place());

  const open = useEffectEvent(() => {
    // An edit that could not be saved stays open on pages without a diff, where its box has no place.
    if (!((selection || editing) && readDiffPage(location.href))) {
      return false;
    }
    // The shortcut does not unlock a question that is already drafted.
    if (step === "button" && !editing) {
      if (!host.isConnected) {
        // A new box needs its lines on the page, to find their commit. Without a spot, they never were.
        return spot !== null;
      }
      asking.setStep("question");
    }
    // An open box whose lines are scrolled away gets the focus once they are back.
    typing.current = true;
    host.shadowRoot?.querySelector("textarea")?.focus();
    return true;
  });
  const leave = useEffectEvent(() => {
    if (editing) {
      closeEdit();
    }
  });
  useEffect(() => {
    const answer = (
      request: PageRequest,
      _: unknown,
      reply: (opened: boolean) => void
    ) => {
      if (request === "open") {
        reply(open());
      }
    };
    browser.runtime.onMessage.addListener(answer);
    return () => {
      leave();
      browser.runtime.onMessage?.removeListener(answer);
    };
  }, []);

  /** Runs one step at a time, because a double click would do it twice. */
  const once = async (run: () => Promise<unknown>) => {
    if (isBusy.current) {
      return;
    }
    isBusy.current = true;
    try {
      await run();
    } finally {
      isBusy.current = false;
    }
  };

  const openThread = () =>
    browser.runtime.sendMessage({
      message: "",
      page,
      type: "draft",
    } satisfies WorkerRequest);

  const draftList = () => {
    // A half-written question keeps its text, as with Escape.
    asking.setStep("button");
    focusNext.current = BAR;
    place();
    questions.draft();
  };

  const showEditBox = (question: Question) => {
    const save = () =>
      once(() => {
        focusNext.current = question.id;
        return closeEdit();
      });
    return (
      <AskBox
        addLabel="Save"
        draftLabel={nameDraft(list.questions.length)}
        key={question.id}
        lines={question.about.lines}
        maxLength={getRoom(
          list.questions.filter(({ id }) => id !== question.id),
          question.about
        )}
        onAdd={save}
        onChange={(text) => setEditing({ ...question, text })}
        onClose={save}
        onDone={() => {
          focusNext.current = question.id;
          setEditing(null);
        }}
        onDraft={() =>
          once(async () => {
            if (await closeEdit()) {
              draftList();
            }
          })
        }
        question={question.text}
      />
    );
  };

  const showNewBox = () => {
    if (!selection || step === "button") {
      return null;
    }
    const waiting = getWaiting(list);
    const full = isFull(waiting, selection);
    const add = () => {
      const id = crypto.randomUUID();
      // Set before the wait, so it is forgotten when the user goes on meanwhile.
      focusNext.current = id;
      return asking.add(selection, id);
    };
    return (
      <AskBox
        draftLabel={
          step === "failed"
            ? "Try again"
            : nameDraft(waiting.length + (full ? 0 : 1))
        }
        isDrafted={step === "opened"}
        isFull={full}
        lines={selection.lines}
        maxLength={getRoom(waiting, selection)}
        onAdd={() => once(add)}
        onChange={(text) => {
          asking.setText(text);
          asking.setStep("question");
        }}
        onClose={() => {
          asking.setStep("button");
          typing.current = false;
          selectAgain(selection);
        }}
        onDone={() => {
          asking.setText("");
          asking.close();
          typing.current = false;
        }}
        onDraft={() =>
          once(async () => {
            if (waiting.length === 0) {
              await asking.draft(selection);
            } else if (full || (await add())) {
              draftList();
            }
          })
        }
        onEdit={() => asking.setStep("question")}
        onOpenThread={openThread}
        question={asking.text}
        status={step === "question" ? undefined : STATUS[step]}
      />
    );
  };

  return (
    <>
      <div className={cn("pogo font-sans", isDark && "dark")}>
        {selection && step === "button" && !editing ? (
          // Above the code around it, but under GitHub's headers.
          <div className={cn("relative z-1 h-0", isPressing && "invisible")}>
            <div
              className="absolute flex"
              style={
                spot
                  ? {
                      // A narrower window pushes it back into the code.
                      left: `max(0px, min(${spot.left}px, 100% - ${spot.width}px))`,
                      top: spot.top,
                    }
                  : undefined
              }
            >
              <AskButton onClick={() => open()} shortcut={shortcut} />
            </div>
          </div>
        ) : (
          <div className="p-2">
            {editing ? showEditBox(editing) : showNewBox()}
          </div>
        )}
      </div>
      {list.questions.map((question, index) => {
        const { id } = question;
        const where = places?.[id] ?? "gone";
        return where === "gone" || editing?.id === id ? null : (
          <Host
            create={createHost}
            elements={elements}
            isDark={isDark}
            key={id}
            name={id}
          >
            <QuestionCard
              isDrafted={list.isDrafted}
              onEdit={async () => {
                if (await closeEdit()) {
                  setEditing(question);
                  typing.current = true;
                }
              }}
              onRemove={() => {
                focusNext.current = (
                  list.questions[index + 1] ?? list.questions[index - 1]
                )?.id;
                change({ id, type: "remove" });
              }}
              place={where}
              question={question}
            />
          </Host>
        );
      })}
      {places ? (
        <Host
          create={createHost}
          elements={elements}
          isDark={isDark}
          name={BAR}
        >
          <QuestionBar
            answer={agent}
            isFailed={questions.isFailed}
            isShown={list.questions.length > 0 && step === "button" && !editing}
            list={list}
            onDone={() => change({ type: "clear" })}
            onDraft={draftList}
            onEdit={() => {
              focusNext.current = BAR;
              change({ type: "editAgain" });
            }}
            onOpenThread={openThread}
          />
        </Host>
      ) : null}
    </>
  );
};

/** Starts over on every pull request, and keeps a half-written question while the user looks at other pages in between. */
export const App = ({ shortcut: saved, ...props }: Props) => {
  const shortcut = useShortcut(props.ctx, saved);
  const [page, setPage] = useState(() => readPage(location.href));
  useEffect(() => {
    const controller = new AbortController();
    navigation.addEventListener(
      "currententrychange",
      () => {
        const next = readPage(location.href);
        setPage((current) =>
          next && next.url !== current?.url ? next : current
        );
      },
      { signal: controller.signal }
    );
    return () => controller.abort();
  }, []);
  return page ? (
    <PullRequestQuestions
      key={page.url}
      page={page}
      shortcut={shortcut}
      {...props}
    />
  ) : null;
};
