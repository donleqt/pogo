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
  /** Whether Enter was pressed again while a question was being saved. */
  const draftsNext = useRef<boolean>(false);
  const questions = useQuestions(ctx, page);
  const { change, list, note, places, setNote } = questions;
  const agent = useAnswer(page, list);
  const { elements, isDark, toField, typing, ...placement } =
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
      onTypedOn: (rest) => setNote((list.isDrafted ? "" : note) + rest),
      onUpdate: () => {
        questions.check();
        place();
      },
      page,
      questions,
    });

  const isAway = editing !== null && places?.[editing.id] === "gone";
  const place = useEffectEvent(() => {
    placement.place({
      box:
        (isAway && "away") ||
        (editing && {
          at: places?.[editing.id] === "here" ? "last" : "top",
          selection: editing.about,
        }) ||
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
      page,
      type: "openThread",
    } satisfies WorkerRequest);

  const draftList = () => {
    // A half-written question keeps its text, as with Escape.
    asking.setStep("button");
    toField.current = true;
    place();
    questions.draft();
  };

  /** Saves the open question. A second Enter that comes before that is done is meant for the composer. */
  const add = (save: () => Promise<boolean>, byKey: boolean) => {
    toField.current = true;
    if (isBusy.current) {
      draftsNext.current ||= byKey;
      return;
    }
    draftsNext.current = false;
    once(async () => {
      if ((await save()) && draftsNext.current) {
        draftList();
      }
    });
  };

  const editQuestion = async (question: Question) => {
    if (await closeEdit()) {
      setEditing(question);
      typing.current = true;
    }
  };

  const remove = (id: string) => {
    // With nothing left in the composer, the page gets the focus.
    toField.current = list.questions.length > 1 || note.trim() !== "";
    change({ id, type: "remove" });
  };

  const showEditBox = (question: Question) => (
    <AskBox
      addLabel="Save"
      draftLabel={nameDraft(list.questions.length)}
      key={question.id}
      lines={question.about.lines}
      maxLength={getRoom(
        {
          note,
          questions: list.questions.filter(({ id }) => id !== question.id),
        },
        question.about
      )}
      onAdd={(byKey) => add(closeEdit, byKey)}
      onChange={(text) => setEditing({ ...question, text })}
      onClose={() => add(closeEdit, false)}
      onDone={() => {
        toField.current = true;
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
      status={
        isAway ? `${question.about.file}, ${question.about.lines}` : undefined
      }
    />
  );

  const showNewBox = () => {
    if (!selection || step === "button") {
      return null;
    }
    const waiting = getWaiting(list);
    const full = isFull(waiting, selection);
    return (
      <AskBox
        draftLabel={
          step === "failed"
            ? "Try again"
            : nameDraft(waiting.questions.length + (full ? 0 : 1))
        }
        isFull={full}
        lines={selection.lines}
        maxLength={getRoom(waiting, selection)}
        onAdd={(byKey) => add(() => asking.add(selection, "question"), byKey)}
        onChange={(text) => {
          asking.setText(text);
          asking.setStep("question");
        }}
        onClose={() => {
          asking.setStep("button");
          draftsNext.current = false;
          toField.current = false;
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
            if (full || (await asking.add(selection, "failed"))) {
              draftList();
            }
          })
        }
        question={asking.text}
        status={step === "failed" ? "T3 Code did not open" : undefined}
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
          <div
            className={cn(
              "p-2",
              // In the place of the composer, which is hidden meanwhile.
              isAway && "fixed inset-x-0 bottom-2 z-40 mx-auto max-w-xl"
            )}
          >
            {editing ? showEditBox(editing) : showNewBox()}
          </div>
        )}
      </div>
      {list.questions.map((question) => {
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
              onEdit={() => editQuestion(question)}
              onRemove={() => remove(id)}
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
            isShown={
              (list.questions.length > 0 || note.trim() !== "") &&
              step === "button" &&
              !editing
            }
            list={list}
            note={note}
            onDone={() => change({ type: "clear" })}
            onDraft={draftList}
            onEdit={() => {
              toField.current = true;
              change({ type: "editAgain" });
            }}
            onEditQuestion={editQuestion}
            onNote={setNote}
            onNoteDone={questions.saveNote}
            onOpenThread={openThread}
            onRemove={remove}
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
