import { cn } from "cn";
import { PencilIcon } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { AgentStatus } from "@/components/agent-status";
import { Button } from "@/components/ui/button";
import type { Question, QuestionList } from "@/lib/question-list";
import { getLeftover, getNoteRoom } from "@/lib/question-list";
import type { Agent, Answer } from "@/lib/t3-code";
import { AgentLine } from "./agent-panel";
import type { ComposerProps } from "./composer";
import { Composer, isTooLong, useComposerKeys } from "./composer";
import { Reply } from "./reply";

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
const getStatus = (answer: Answer | null) =>
  answer && answer.status !== "unsent" ? answer.status : null;

/** Says what became of the draft, or what is wrong. It is there before it says something, so a screen reader hears it. */
const BarStatus = ({
  answer,
  isFailed,
  isShown,
  list: { isDrafted, questions },
  note,
}: {
  answer: Answer | null;
  isFailed: boolean;
  isShown: boolean;
  list: QuestionList;
  note: string;
}) => {
  const status = getStatus(answer);
  return (
    <span
      className={cn(
        isShown &&
          (isDrafted
            ? "px-1.5 font-semibold"
            : "w-full has-[.sr-only]:absolute")
      )}
      role="status"
    >
      {isShown && isDrafted && status ? <AgentStatus status={status} /> : null}
      {isShown && isDrafted && !status ? "Opened in T3 Code" : null}
      {isShown && !isDrafted ? (
        <Waiting isFailed={isFailed} note={note} questions={questions} />
      ) : null}
    </span>
  );
};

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
  <div className="ml-auto flex items-center gap-2">
    {getStatus(answer) ? null : (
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
  agent,
  answer,
  at,
  isFailed,
  isShown,
  list,
  onDone,
  onEdit,
  onOpenThread,
  ...composer
}: ComposerProps & {
  /** What the agent does in the thread, also without these questions. */
  agent: Agent | null;
  answer: Answer | null;
  /** When Pogo last looked what the agent does. */
  at: number;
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
  const leftover = getLeftover({ ...list, note: composer.note });
  const draft = list.draftedAt ?? 0;
  const reply = isShown && opened === draft && answer?.reply;

  return (
    <div
      className={cn(
        "outline-none",
        isShown
          ? "bg-popover text-popover-foreground focus-visible:ring-ring/50 pointer-events-auto flex max-w-full gap-2 rounded-xl border p-2 text-sm whitespace-nowrap shadow-lg focus-visible:ring-3"
          : "absolute",
        reply ? "min-h-0 flex-col" : "flex-wrap items-center",
        isShown && !list.isDrafted && "w-full max-w-135",
        list.isDrafted && (reply || leftover) && "w-full max-w-100"
      )}
      ref={bar}
      tabIndex={-1}
    >
      {isShown && !list.isDrafted && agent ? (
        <p className="flex w-full items-center gap-2 px-1.5 font-semibold">
          <AgentLine agent={agent} at={at} />
        </p>
      ) : null}
      <BarStatus
        answer={answer}
        isFailed={isFailed}
        isShown={isShown}
        list={list}
        note={composer.note}
      />
      {reply ? (
        <section
          aria-label="Answer"
          className="focus-visible:ring-ring/50 -mx-2 min-h-0 w-[calc(100%+1rem)] shrink-99999 overflow-y-auto overscroll-contain border-y px-3.5 py-3 text-left wrap-anywhere whitespace-normal outline-none focus-visible:ring-3 focus-visible:ring-inset"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a long answer scrolls with the arrow keys
          tabIndex={0}
        >
          <Reply>{reply}</Reply>
        </section>
      ) : null}
      {isShown && leftover ? (
        <p className="max-h-28 w-full overflow-y-auto px-1.5 wrap-anywhere whitespace-pre-wrap">
          <span className="text-muted-foreground">Not in the draft: </span>
          {leftover}
        </p>
      ) : null}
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
  );
};
