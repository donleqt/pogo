import { cn } from "cn";
import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { QuestionList } from "@/lib/question-list";
import { nameDraft } from "./ask-box";

const getStatus = (count: number, isDrafted: boolean, isFailed: boolean) => {
  if (isDrafted) {
    return "Opened in T3 Code";
  }
  if (isFailed) {
    return "T3 Code did not open";
  }
  return count === 1 ? "1 question" : `${count} questions`;
};

/** Drafts the listed questions together. Hidden, it stays on the page, so a screen reader says what it shows next. */
export const QuestionBar = ({
  isFailed,
  isShown,
  list: { isDrafted, questions },
  onDone,
  onDraft,
  onEdit,
  onOpenThread,
}: {
  /** Whether the last draft did not open. */
  isFailed: boolean;
  isShown: boolean;
  list: QuestionList;
  onDone: () => void;
  onDraft: () => void;
  onEdit: () => void;
  onOpenThread: () => void;
}) => (
  // Over GitHub's headers, but only as wide as it has to be.
  <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-2">
    <div
      className={cn(
        "outline-none",
        isShown &&
          "bg-popover text-popover-foreground focus-visible:ring-ring/50 pointer-events-auto flex items-center gap-2 rounded-xl border p-2 pl-3 text-sm whitespace-nowrap shadow-lg focus-visible:ring-3"
      )}
      tabIndex={-1}
    >
      <span role="status">
        {isShown ? getStatus(questions.length, isDrafted, isFailed) : null}
      </span>
      {isShown && isDrafted ? (
        <>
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
          <Button onClick={onOpenThread} size="sm" variant="outline">
            Open thread
          </Button>
          <Button onClick={onDone} size="sm" variant="ghost">
            Done
          </Button>
        </>
      ) : null}
      {isShown && !isDrafted ? (
        <Button onClick={onDraft} size="sm">
          {isFailed ? "Try again" : nameDraft(questions.length)}
        </Button>
      ) : null}
    </div>
  </div>
);
