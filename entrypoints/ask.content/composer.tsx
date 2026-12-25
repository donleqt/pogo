import { CornerDownLeftIcon, XIcon } from "lucide-react";
import type { MouseEvent, RefObject } from "react";
import { useEffect, useEffectEvent, useLayoutEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Question } from "@/lib/question-list";
import { getNoteRoom } from "@/lib/question-list";
import { nameDraft } from "./ask-box";
import { useKeys } from "./use-keys";

export interface ComposerProps {
  note: string;
  onDraft: () => void;
  onEditQuestion: (question: Question) => void;
  onNote: (note: string) => void;
  onNoteDone: () => void;
  onRemove: (id: string) => void;
}

/** Whether one draft cannot hold the note, as when another tab added a question meanwhile. */
export const isTooLong = (note: string, questions: Question[]) =>
  note.trim().length > getNoteRoom(questions);

/** Neither drafts nor takes the focus with the second click of two, because the first was on what was here before. */
const ignoreSecondClick = (event: MouseEvent) => {
  if (event.detail > 1) {
    event.preventDefault();
  }
};

/** Handles the keys of the composer. Call it in what is there before it, because the element around both stops every key. */
export const useComposerKeys = (
  bar: RefObject<HTMLElement | null>,
  { onDraft, onRemove }: Pick<ComposerProps, "onDraft" | "onRemove">
) =>
  useKeys(
    () => bar.current?.querySelector("form") ?? null,
    (event) => {
      const target = event.composedPath()[0] as HTMLElement;
      const isField = target instanceof HTMLTextAreaElement;
      if (event.key === "Escape") {
        event.preventDefault();
        target.blur();
      } else if (
        event.key === "Enter" &&
        (event.metaKey || event.ctrlKey || (isField && !event.shiftKey))
      ) {
        event.preventDefault();
        // An Enter still held from the box is not one for the draft.
        if (!event.repeat) {
          onDraft();
        }
      } else if (
        ["Backspace", "Delete"].includes(event.key) &&
        // Held to empty the field, it must not go on to the questions.
        !event.repeat
      ) {
        const id = target.closest("li")?.dataset.id;
        if (id) {
          // The field gets the focus at once, and would lose a letter to this key.
          event.preventDefault();
          onRemove(id);
        } else if (isField && !target.value && event.key === "Backspace") {
          bar.current
            ?.querySelector<HTMLElement>("li:last-child button")
            ?.focus();
        }
      }
    }
  );

/** Collects the questions and a note for all of them, for one draft. */
export const Composer = ({
  bar,
  isFailed,
  note,
  onDraft,
  onEditQuestion,
  onNote,
  onNoteDone,
  onRemove,
  questions,
}: ComposerProps & {
  /** Gets the focus when the draft takes the place of the composer. */
  bar: RefObject<HTMLElement | null>;
  /** Whether the last draft did not open. */
  isFailed: boolean;
  questions: Question[];
}) => {
  useLayoutEffect(() => {
    const element = bar.current;
    return () => {
      // Keys would go to the page while the user still types.
      if (element?.querySelector(":focus")) {
        element.focus({ preventScroll: true });
      }
    };
  }, [bar]);
  const leave = useEffectEvent(onNoteDone);
  // A field that goes away does not say that it lost the focus.
  useEffect(() => () => leave(), []);

  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onDraft();
      }}
    >
      {questions.length > 0 ? (
        <ol
          aria-label="Questions"
          className="flex max-h-16 flex-wrap gap-1 overflow-y-auto"
        >
          {questions.map((question) => {
            const { about, id, text } = question;
            return (
              <li
                className="bg-muted flex max-w-full rounded-md sm:max-w-60"
                data-id={id}
                key={id}
              >
                <Button
                  aria-label={`Edit question about ${about.lines}: ${text}`}
                  className="min-w-0 shrink"
                  onClick={() => onEditQuestion(question)}
                  size="xs"
                  title={`${about.file}, ${about.lines}\n${text}`}
                  variant="ghost"
                >
                  {about.lines}
                  <span className="truncate font-normal">{text}</span>
                </Button>
                <Button
                  aria-label={`Remove question about ${about.lines}`}
                  className="text-muted-foreground"
                  onClick={({ detail }) => {
                    // The second click of two is on the next question by then.
                    if (detail < 2) {
                      onRemove(id);
                    }
                  }}
                  onMouseDown={ignoreSecondClick}
                  size="icon-xs"
                  title="Remove question"
                  variant="ghost"
                >
                  <XIcon />
                </Button>
              </li>
            );
          })}
        </ol>
      ) : null}
      <div className="flex flex-wrap items-end justify-end gap-2">
        <Textarea
          aria-label="Add more"
          className="max-h-28 min-h-8 w-auto min-w-44 flex-1 resize-none py-1.5 whitespace-pre-wrap"
          maxLength={getNoteRoom(questions)}
          onBlur={onNoteDone}
          onChange={(event) => onNote(event.target.value)}
          placeholder="Add more"
          rows={1}
          value={note}
        />
        <Button
          disabled={questions.length === 0 || isTooLong(note, questions)}
          onClick={ignoreSecondClick}
          onMouseDown={ignoreSecondClick}
          type="submit"
        >
          {isFailed ? "Try again" : nameDraft(questions.length)}
          <CornerDownLeftIcon className="opacity-70" />
        </Button>
      </div>
    </form>
  );
};
