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
import { getLeftover, getRoom, getWaiting, isFull } from "@/lib/question-list";
import { AgentCorner, CORNER } from "./agent-corner";
import { AskBox, AskButton, nameDraft } from "./ask-box";
import { Host } from "./host";
import { QuestionBar } from "./question-bar";
import { QuestionCard } from "./question-card";
import type { View } from "./use-agent";
import { useAgent } from "./use-agent";
import { useNewQuestion } from "./use-new-question";
import { BAR, usePlacement } from "./use-placement";
import { useQuestions } from "./use-questions";
import { useSecondClick } from "./use-second-click";
import { useShortcut } from "./use-shortcut";

/** Finds out what the user looks at, for somebody who follows this pull request. */
const readView = ({ url }: PullRequest): View => {
  if (readPage(location.href)?.url !== url) {
    return "elsewhere";
  }
  return readDiffPage(location.href) ? "code" : "other";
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
  view,
}: Props & { page: PullRequest; view: View }) => {
  /** A listed question with the text it is getting. Its box covers the one for a new question. */
  const [editing, setEditing] = useState<Question | null>(null);
  /** Whether its box opened over the page. It stays there, because its lines may be out of view. */
  const [opensAway, setOpensAway] = useState(false);
  /** Whether the user is at the text for all questions. It can be empty for a moment then, without going away. */
  const [isWriting, setIsWriting] = useState(false);
  /** The question that is being saved, and whether the list is drafted after it. */
  const saving = useRef<{ drafts: boolean; key: string } | null>(null);
  const questions = useQuestions(ctx, page);
  const { change, list, note, places, setNote } = questions;
  const { agent, answer, at } = useAgent(page, list, view);
  const { elements, isDark, toField, typing, ...placement } =
    usePlacement(host);
  useSecondClick();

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
      onTypedOn: (rest) =>
        setNote((getWaiting({ ...list, note }).note ?? "") + rest),
      onUpdate: () => {
        questions.check();
        place();
      },
      page,
      questions,
    });

  const isAway =
    editing !== null &&
    places !== null &&
    (opensAway || places[editing.id] === "gone");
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
    const reply = (
      request: PageRequest,
      _: unknown,
      send: (opened: boolean) => void
    ) => {
      if (request === "open") {
        send(open());
      }
    };
    browser.runtime.onMessage.addListener(reply);
    return () => {
      leave();
      browser.runtime.onMessage?.removeListener(reply);
    };
  }, []);

  const openThread = (action?: string) =>
    browser.runtime.sendMessage({
      action,
      page,
      type: "openThread",
    } satisfies WorkerRequest);

  const draftList = () => {
    // A half-written question keeps its text, as with Escape.
    asking.setStep("button");
    place();
    questions.draft();
  };

  /** Saves the open question once, also on a double click. A second Enter that comes before that is done is meant for the composer. */
  const finish = async (
    key: string,
    save: () => Promise<boolean>,
    { byKey = false, drafts = false }
  ) => {
    toField.current = true;
    if (saving.current?.key === key) {
      saving.current.drafts ||= byKey || drafts;
      return;
    }
    const own = { drafts, key };
    saving.current = own;
    const isSaved = await save();
    // The user can be at the next question by now, which goes in the same draft.
    if (saving.current === own) {
      saving.current = null;
      if (isSaved && own.drafts) {
        draftList();
      }
    }
  };

  /** Leaves the open question without the draft that waits for its save. */
  const cancelDraft = () => {
    if (saving.current) {
      saving.current.drafts = false;
    }
  };

  const editQuestion = async (question: Question) => {
    if (await closeEdit()) {
      setEditing(question);
      // GitHub keeps the lines of a collapsed file on the page, but hides them.
      setOpensAway(!elements.get(question.id)?.checkVisibility());
      typing.current = true;
    }
  };

  const remove = (id: string) => {
    if (editing || step !== "button") {
      // The composer is hidden while a box is open.
      typing.current = true;
    } else {
      // With nothing left in the composer, the page gets the focus.
      toField.current = list.questions.length > 1 || note.trim() !== "";
    }
    place();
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
      onAdd={(byKey) => finish(question.id, closeEdit, { byKey })}
      onChange={(text) => setEditing({ ...question, text })}
      onClose={() => {
        cancelDraft();
        finish(question.id, closeEdit, {});
      }}
      onDone={() => {
        cancelDraft();
        toField.current = true;
        setEditing(null);
      }}
      onDraft={() => finish(question.id, closeEdit, { drafts: true })}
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
    const count = waiting.questions.length;
    const full = isFull(waiting, selection);
    return (
      <AskBox
        draftLabel={
          step === "failed" ? "Try again" : nameDraft(count + (full ? 0 : 1))
        }
        fullOf={full ? (count > 0 && "questions") || "text" : undefined}
        lines={selection.lines}
        maxLength={getRoom(waiting, selection)}
        onAdd={(byKey) =>
          finish(selection.link, () => asking.add(selection, "question"), {
            byKey,
          })
        }
        onChange={(text) => {
          asking.setText(text);
          asking.setStep("question");
        }}
        onClose={() => {
          asking.setStep("button");
          cancelDraft();
          toField.current = false;
          typing.current = false;
          selectAgain(selection);
        }}
        onDone={() => {
          cancelDraft();
          asking.setText("");
          asking.close();
          typing.current = false;
        }}
        onDraft={() =>
          finish(
            selection.link,
            async () => full || asking.add(selection, "failed"),
            { drafts: true }
          )
        }
        question={asking.text}
        status={step === "failed" ? "T3 Code did not open" : undefined}
      />
    );
  };

  /** Whether the questions have the corner. An open box takes the place of all of it, because its buttons can be in the same corner. */
  const hasBar =
    places !== null &&
    (list.questions.length > 0 || note.trim() !== "" || isWriting) &&
    step === "button" &&
    !editing;
  const getCornerUse = () => {
    // An edit that could not be saved stays open on pages without code, where its box is not shown.
    if (view === "code" && (editing || step !== "button")) {
      return "nothing";
    }
    if (!hasBar) {
      return "status";
    }
    return list.isDrafted ? "answer" : "questions";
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
              isAway && `${CORNER} ml-auto max-w-135 p-0`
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
      {view === "elsewhere" ? null : (
        <Host
          create={createHost}
          elements={elements}
          isDark={isDark}
          name={BAR}
        >
          <AgentCorner
            agent={agent}
            at={at}
            onOpenThread={openThread}
            page={page}
            shows={getCornerUse()}
          >
            <QuestionBar
              agent={agent}
              answer={answer}
              at={at}
              isFailed={questions.isFailed}
              isShown={hasBar}
              list={list}
              note={note}
              onDone={async () => {
                const next = await change({
                  draftedAt: list.draftedAt,
                  type: "clear",
                });
                // Another tab may have started a new list, which has its own note. The saved part of this one stays by itself.
                if (
                  next?.questions.length === 0 &&
                  note !== (list.note ?? "")
                ) {
                  setNote(getLeftover({ ...list, note }) || null);
                }
              }}
              onDraft={() => {
                toField.current = true;
                draftList();
              }}
              onEdit={() => {
                toField.current = true;
                change({ type: "editAgain" });
              }}
              onEditQuestion={editQuestion}
              onNote={(text) => {
                setIsWriting(true);
                setNote(text);
              }}
              onNoteDone={() => {
                setIsWriting(false);
                questions.saveNote();
              }}
              onOpenThread={() => openThread()}
              onRemove={remove}
            />
          </AgentCorner>
        </Host>
      )}
    </>
  );
};

/** Starts over on every pull request, and keeps a half-written question while the user looks at other pages in between. */
export const App = ({ shortcut: saved, ...props }: Props) => {
  const shortcut = useShortcut(props.ctx, saved);
  const [{ page, view }, setPlace] = useState(() => {
    const first = readPage(location.href);
    return { page: first, view: first && readView(first) };
  });
  useEffect(() => {
    const controller = new AbortController();
    navigation.addEventListener(
      "currententrychange",
      () => {
        const next = readPage(location.href);
        setPlace((current) => {
          const followed =
            next && next.url !== current.page?.url ? next : current.page;
          const seen = followed && readView(followed);
          return followed === current.page && seen === current.view
            ? current
            : { page: followed, view: seen };
        });
      },
      { signal: controller.signal }
    );
    return () => controller.abort();
  }, []);
  return page && view ? (
    <PullRequestQuestions
      key={page.url}
      page={page}
      shortcut={shortcut}
      view={view}
      {...props}
    />
  ) : null;
};
