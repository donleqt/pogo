import { PencilIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const IS_MAC = navigator.platform.startsWith("Mac");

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

/** Takes a question about some lines. Once it is drafted, only editing it lets it be drafted again. */
export const AskBox = ({
  drafted,
  lines,
  maxLength,
  onChange,
  onClose,
  onDone,
  onDraft,
  onEdit,
  onOpenThread,
  question,
}: {
  /** Says where the draft went. Nothing until there is one. */
  drafted?: string | undefined;
  lines: string;
  maxLength?: number;
  onChange: (question: string) => void;
  /** Closes the box and keeps the question. */
  onClose: () => void;
  /** Closes the box and drops the question. */
  onDone: () => void;
  onDraft: () => void;
  onEdit: () => void;
  onOpenThread?: () => void;
  question: string;
}) => {
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // A kept question can be too long once it is about other lines.
  const blocked =
    !question.trim() ||
    (maxLength !== undefined && question.length > maxLength);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!(box.current && event.composedPath().includes(box.current))) {
      return;
    }
    // GitHub's shortcuts would take these keys for its own.
    event.stopImmediatePropagation();
    if (event.type !== "keydown" || event.isComposing) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    } else if (
      event.key === "Enter" &&
      (event.metaKey || event.ctrlKey) &&
      !drafted
    ) {
      event.preventDefault();
      if (!(blocked || event.repeat)) {
        onDraft();
      }
    }
  });
  useEffect(() => {
    const controller = new AbortController();
    for (const type of ["keydown", "keypress", "keyup"] as const) {
      // From the window down, because GitHub also listens before a key reaches the box.
      addEventListener(type, (event) => onKey(event), {
        capture: true,
        signal: controller.signal,
      });
    }
    return () => controller.abort();
  }, []);

  // Taking the focus scrolls only the field into view, not the buttons under it.
  useEffect(() => {
    // Newer Chrome returns a promise here, which React would take for a cleanup.
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    if (drafted) {
      // Not on a button, which a held Enter would press.
      box.current?.focus({ preventScroll: true });
    } else {
      // Typing goes on after the text that is already there.
      field.current?.setSelectionRange(-1, -1);
    }
  }, [drafted]);

  return (
    <div
      className="bg-popover text-popover-foreground flex flex-col gap-2 rounded-lg border p-3 text-left font-sans text-sm whitespace-normal outline-none"
      ref={box}
      tabIndex={-1}
    >
      {drafted ? (
        <div className="flex items-start gap-2">
          <p className="text-muted-foreground max-h-40 min-w-0 flex-1 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
            {question.trim()}
          </p>
          <Button
            aria-label="Edit question"
            className="text-muted-foreground"
            onClick={onEdit}
            size="icon-xs"
            title="Edit question"
            variant="ghost"
          >
            <PencilIcon />
          </Button>
        </div>
      ) : (
        <Textarea
          aria-label={`Ask about ${lines}`}
          autoFocus
          className="max-h-60"
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          placeholder={`Ask about ${lines}`}
          ref={field}
          value={question}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {drafted ? (
          <>
            <span className="min-w-32 flex-1" role="status">
              {drafted}
            </span>
            {onOpenThread ? (
              <Button onClick={onOpenThread} size="sm" variant="outline">
                Open thread
              </Button>
            ) : null}
            <Button onClick={onDone} size="sm" variant="ghost">
              Done
            </Button>
          </>
        ) : (
          <>
            <Button
              className="ml-auto"
              onClick={onDone}
              size="sm"
              variant="ghost"
            >
              Cancel
            </Button>
            {/* Without a key, this same button would turn into "Open thread". */}
            <Button disabled={blocked} key="draft" onClick={onDraft} size="sm">
              Draft in T3 Code
              <kbd className="font-sans text-xs opacity-70">
                {IS_MAC ? "⌘" : "Ctrl"} Enter
              </kbd>
            </Button>
          </>
        )}
      </div>
    </div>
  );
};
