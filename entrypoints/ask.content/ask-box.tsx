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
    className="h-5 rounded-full px-2.5 leading-none"
    onClick={onClick}
    // Keeps the focus and the selected code where they are.
    onMouseDown={(event) => event.preventDefault()}
    size="xs"
  >
    Ask agent
    {shortcut ? (
      <kbd className="font-sans text-xs opacity-70">{shortcut}</kbd>
    ) : null}
  </Button>
);

/** Takes a question about some lines. Once it is drafted, it can open the same draft again. */
export const AskBox = ({
  drafted,
  lines,
  maxLength,
  onChange,
  onClose,
  onDone,
  onDraft,
  onReopen,
  question,
}: {
  /** Says where the draft went. Nothing until there is one. */
  drafted?: string | undefined;
  lines: string;
  maxLength?: number;
  onChange: (question: string) => void;
  onClose: () => void;
  onDone: () => void;
  onDraft: () => void;
  onReopen?: () => void;
  question: string;
}) => {
  const box = useRef<HTMLDivElement>(null);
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

  // Not on a button, which a held Enter would press.
  useEffect(() => {
    if (drafted) {
      box.current?.focus({ preventScroll: true });
    }
  }, [drafted]);

  return (
    <div
      className="bg-popover text-popover-foreground flex flex-col gap-2 rounded-lg border p-3 text-left font-sans text-sm whitespace-normal outline-none"
      ref={box}
      tabIndex={-1}
    >
      {drafted ? (
        <p className="text-muted-foreground max-h-40 overflow-y-auto wrap-anywhere whitespace-pre-wrap">
          {question.trim()}
        </p>
      ) : (
        <Textarea
          aria-label={`Ask about ${lines}`}
          autoFocus
          className="max-h-60"
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          placeholder={`Ask about ${lines}`}
          value={question}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {drafted ? (
          <>
            <span className="min-w-32 flex-1" role="status">
              {drafted}
            </span>
            {onReopen ? (
              <Button onClick={onReopen} size="sm" variant="outline">
                Reopen
              </Button>
            ) : null}
            <Button onClick={onDone} size="sm" variant="ghost">
              Done
            </Button>
          </>
        ) : (
          <Button
            className="ml-auto"
            disabled={blocked}
            onClick={onDraft}
            size="sm"
          >
            Draft in T3 Code
            <kbd className="font-sans text-xs opacity-70">
              {IS_MAC ? "⌘" : "Ctrl"} Enter
            </kbd>
          </Button>
        )}
      </div>
    </div>
  );
};
