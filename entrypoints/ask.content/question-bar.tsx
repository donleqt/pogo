import { cn } from "cn";
import { PencilIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Question, QuestionList } from "@/lib/question-list";
import { getNoteRoom } from "@/lib/question-list";
import type { Answer } from "@/lib/t3-code";
import type { ComposerProps } from "./composer";
import { Composer, isTooLong, useComposerKeys } from "./composer";
import { Reply } from "./reply";

const AGENT = {
  done: { dot: "bg-success", text: "Answered" },
  needsYou: { dot: "bg-warning", text: "Agent needs you" },
  stopped: { dot: "bg-muted-foreground", text: "Agent stopped" },
  working: { dot: "bg-info", text: "Agent is working" },
};

/** What keeps the composer from drafting, or from taking more. */
const getProblem = (questions: Question[], note: string, isFailed: boolean) => {
  if (questions.length === 0) {
    return "Ask about some lines to draft this";
  }
  if (isTooLong(note, questions)) {
    return "Not saved, too long for one draft. Shorten it or remove a question.";
  }
  if (isFailed) {
    return "T3 Code did not open";
  }
  return note.length < getNoteRoom(questions) ? null : "This draft is full";
};

/** Says what is wrong. The count is only for screen readers, because the button has it too. */
const Waiting = ({
  isFailed,
  note,
  questions,
}: {
  isFailed: boolean;
  note: string;
  questions: Question[];
}) => {
  const problem = getProblem(questions, note, isFailed);
  return problem ? (
    <span className="px-1 whitespace-normal">{problem}</span>
  ) : (
    <span className="sr-only">
      {questions.length === 1 ? "1 question" : `${questions.length} questions`}
    </span>
  );
};

/** What the agent does. Nothing until the user sent the questions, or when Pogo cannot know. */
const getAgent = (answer: Answer | null) =>
  answer && answer.status !== "unsent" ? AGENT[answer.status] : null;

const DraftedButtons = ({
  answer,
  isOpen,
  onDone,
  onEdit,
  onOpenThread,
  onToggle,
}: {
  answer: Answer | null;
  isOpen: boolean;
  onDone: () => void;
  onEdit: () => void;
  onOpenThread: () => void;
  onToggle: () => void;
}) => (
  <div className="flex items-center gap-2">
    {getAgent(answer) ? null : (
      <Button
        aria-label="Edit questions"
        className="text-muted-foreground"
        onClick={onEdit}
        size="icon-xs"
        title="Edit questions"
        variant="ghost"
      >
        <PencilIcon />
      </Button>
    )}
    {answer?.reply ? (
      <Button
        aria-expanded={isOpen}
        onClick={onToggle}
        size="sm"
        variant={isOpen ? "outline" : "default"}
      >
        {isOpen ? "Hide answer" : "Show answer"}
      </Button>
    ) : null}
    <Button
      onClick={onOpenThread}
      size="sm"
      variant={
        answer?.status === "needsYou" || answer?.status === "stopped"
          ? "default"
          : "outline"
      }
    >
      Open thread
    </Button>
    <Button onClick={onDone} size="sm" variant="ghost">
      Done
    </Button>
  </div>
);

/** Collects the listed questions for one draft, then shows what the agent does with them. Hidden, it stays on the page, so a screen reader says what it shows next. */
export const QuestionBar = ({
  answer,
  isFailed,
  isShown,
  list,
  onDone,
  onEdit,
  onOpenThread,
  ...composer
}: ComposerProps & {
  answer: Answer | null;
  /** Whether the last draft did not open. */
  isFailed: boolean;
  isShown: boolean;
  list: QuestionList;
  onDone: () => void;
  onEdit: () => void;
  onOpenThread: () => void;
}) => {
  const bar = useRef<HTMLDivElement>(null);
  useComposerKeys(bar, composer);
  useLayoutEffect(() => {
    if (!isShown) {
      // Its keys are the page's again.
      bar.current?.blur();
    }
  }, [isShown]);
  /** The draft whose answer is open. The answer to another one never opens by itself. */
  const [opened, setOpened] = useState<number>();
  const agent = getAgent(answer);
  const draft = list.draftedAt ?? 0;
  const reply = isShown && opened === draft && answer?.reply;

  return (
    // Over GitHub's headers, but only as wide as it has to be.
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-2">
      {reply ? (
        <section
          aria-label="Answer"
          className="bg-popover text-popover-foreground focus-visible:ring-ring/50 pointer-events-auto max-h-[60vh] w-full max-w-lg overflow-y-auto rounded-xl border p-4 text-left text-sm wrap-anywhere whitespace-normal shadow-lg outline-none focus-visible:ring-3"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a long answer scrolls with the arrow keys
          tabIndex={0}
        >
          <Reply>{reply}</Reply>
        </section>
      ) : null}
      <div
        className={cn(
          "outline-none",
          isShown &&
            "bg-popover text-popover-foreground focus-visible:ring-ring/50 pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-xl border p-2 text-sm whitespace-nowrap shadow-lg focus-visible:ring-3",
          isShown && !list.isDrafted && "w-full max-w-xl",
          list.isDrafted && !reply && "pl-3"
        )}
        ref={bar}
        tabIndex={-1}
      >
        <span
          className={cn(
            "flex items-center gap-2",
            list.isDrafted
              ? reply && "sr-only"
              : "w-full has-[.sr-only]:absolute"
          )}
          role="status"
        >
          {agent && isShown ? (
            <span className={cn("size-2 rounded-full", agent.dot)} />
          ) : null}
          {isShown && list.isDrafted
            ? (agent?.text ?? "Opened in T3 Code")
            : null}
          {isShown && !list.isDrafted ? (
            <Waiting
              isFailed={isFailed}
              note={composer.note}
              questions={list.questions}
            />
          ) : null}
        </span>
        {isShown && list.isDrafted ? (
          <DraftedButtons
            answer={answer}
            isOpen={Boolean(reply)}
            onDone={onDone}
            onEdit={onEdit}
            onOpenThread={onOpenThread}
            onToggle={() => setOpened(reply ? undefined : draft)}
          />
        ) : null}
        {isShown && !list.isDrafted ? (
          <Composer
            bar={bar}
            isFailed={isFailed}
            questions={list.questions}
            {...composer}
          />
        ) : null}
      </div>
    </div>
  );
};
