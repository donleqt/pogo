import { CornerDownLeftIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useKeys } from "./use-keys";

const IS_MAC = navigator.platform.startsWith("Mac");

const FULL = {
  questions: "This draft is full",
  text: "No room for a question. Cancel, then shorten your text.",
};

export const nameDraft = (count: number) =>
  count > 1 ? `Draft ${count} in T3 Code` : "Draft in T3 Code";

/** Offers to ask about the lines next to it. */
export const AskButton = ({
  onClick,
  shortcut,
}: {
  onClick: () => void;
  /** The keys that do the same, if there are any. */
  shortcut?: string | undefined;
}) => (
  <Button
    // The light ring is its edge on every line color. Hover and press darken the gradient, never the text.
    className="text-brand-foreground focus-visible:outline-foreground h-5 rounded-full border-0 bg-(image:--brand) bg-white px-2.5 leading-none bg-blend-multiply shadow-sm ring-1 shadow-black/40 ring-white/70 outline-offset-2 hover:bg-neutral-300 focus-visible:ring-1 focus-visible:ring-white/70 focus-visible:outline-2 focus-visible:outline-solid active:bg-neutral-400"
    onClick={onClick}
    // Keeps the focus and the selected code where they are.
    onMouseDown={(event) => event.preventDefault()}
    size="xs"
  >
    Ask agent
    {shortcut ? (
      <kbd className="font-sans text-xs font-normal">{shortcut}</kbd>
    ) : null}
  </Button>
);

/** Takes a question about some lines. */
export const AskBox = ({
  addLabel = "Add",
  draftLabel = nameDraft(1),
  fullOf,
  lines,
  maxLength,
  onAdd,
  onChange,
  onClose,
  onDone,
  onDraft,
  question,
  status,
}: {
  addLabel?: string;
  draftLabel?: string;
  /** What leaves no room for this question in the draft. Listed questions can still be drafted. */
  fullOf?: "questions" | "text" | undefined;
  lines: string;
  maxLength?: number;
  /** Puts the question on the list, or its new text. `byKey` when Enter was pressed for it. */
  onAdd: (byKey: boolean) => void;
  onChange: (question: string) => void;
  /** Closes the box and keeps the question. */
  onClose: () => void;
  /** Closes the box and drops what was typed. */
  onDone: () => void;
  onDraft: () => void;
  question: string;
  /** Says when the draft did not open, or which lines it is about when they are not on the page. */
  status?: string | undefined;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const isBlocked =
    fullOf !== undefined ||
    !question.trim() ||
    // A kept question can be too long once it is about other lines.
    (maxLength !== undefined && question.length > maxLength);

  const canDraft = fullOf === "questions" || !isBlocked;

  useKeys(
    () => box.current,
    (event) => {
      const toDraft = event.metaKey || event.ctrlKey;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (
        event.key === "Enter" &&
        // On a button, Enter alone presses it.
        (toDraft ||
          (!event.shiftKey && event.composedPath()[0] === field.current))
      ) {
        // It would type a line break.
        event.preventDefault();
        if (event.repeat) {
          return;
        }
        if (toDraft && canDraft) {
          onDraft();
        } else if (!(toDraft || isBlocked)) {
          onAdd(true);
        }
      }
    }
  );

  // Taking the focus scrolls only the field into view, not the buttons under it.
  useEffect(() => {
    // Newer Chrome returns a promise here, which React would take for a cleanup.
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    // Typing goes on after the text that is already there.
    field.current?.setSelectionRange(-1, -1);
  }, []);

  return (
    <div
      className="bg-popover text-popover-foreground flex flex-col gap-2 rounded-lg border p-3 text-left font-sans text-sm whitespace-normal outline-none"
      ref={box}
      tabIndex={-1}
    >
      <Textarea
        aria-label={`Ask about ${lines}`}
        autoFocus
        className="max-h-60"
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        placeholder={fullOf ? FULL[fullOf] : `Ask about ${lines}`}
        readOnly={fullOf !== undefined}
        ref={field}
        value={question}
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="flex-1 not-empty:min-w-36" role="status">
          {status}
        </span>
        <Button onClick={onDone} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button
          disabled={!canDraft}
          onClick={onDraft}
          size="sm"
          variant="outline"
        >
          {draftLabel}
          <kbd className="font-sans text-xs opacity-70 max-sm:hidden">
            {IS_MAC ? "⌘" : "Ctrl"} Enter
          </kbd>
        </Button>
        <Button disabled={isBlocked} onClick={() => onAdd(false)} size="sm">
          {addLabel}
          <CornerDownLeftIcon className="opacity-70" />
        </Button>
      </div>
    </div>
  );
};
