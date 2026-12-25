import { CornerDownLeftIcon, XIcon } from "lucide-react";
import type { RefObject } from "react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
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

/** Handles the keys of the composer. Call it in what is there before it, because the element around both stops every key. */
export const useComposerKeys = (
  bar: RefObject<HTMLElement | null>,
  { onDraft, onRemove }: Pick<ComposerProps, "onDraft" | "onRemove">
) => {
  /** Whether the key that is down removed a question. */
  const hasRemoved = useRef<boolean>(false);
  /** Goes from the empty field to the last question, and removes one that has the focus. */
  const goBack = (event: KeyboardEvent, target: HTMLElement) => {
    // Held to empty the field, it must not go on to the questions, nor from them to the text.
    if (event.repeat) {
      if (hasRemoved.current) {
        event.preventDefault();
      }
      return;
    }
    const id = target.closest("li")?.dataset.id;
    hasRemoved.current = Boolean(id);
    if (id) {
      // The field gets the focus at once, and would lose a letter to this key.
      event.preventDefault();
      onRemove(id);
    } else if (
      event.key === "Backspace" &&
      target instanceof HTMLTextAreaElement &&
      !target.value
    ) {
      bar.current?.querySelector<HTMLElement>("li:last-child button")?.focus();
    }
  };
  useKeys(
    () => bar.current?.querySelector("form") ?? null,
    (event) => {
      const target = event.composedPath()[0] as HTMLElement;
      if (event.key === "Escape") {
        event.preventDefault();
        target.blur();
      } else if (
        event.key === "Enter" &&
        (event.metaKey ||
          event.ctrlKey ||
          (target instanceof HTMLTextAreaElement && !event.shiftKey))
      ) {
        event.preventDefault();
        // An Enter still held from the box is not one for the draft.
        if (!event.repeat) {
          onDraft();
        }
      } else if (["Backspace", "Delete"].includes(event.key)) {
        goBack(event, target);
      }
    }
  );
};

/** One listed question. */
const Chip = ({
  onEdit,
  onRemove,
  question: { about, id, text },
}: {
  onEdit: () => void;
  onRemove: () => void;
  question: Question;
}) => {
  const chip = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    const element = chip.current;
    return () => {
      // Keys would go to the page when it goes away with the focus.
      if (element?.querySelector(":focus")) {
        element
          .closest("form")
          ?.querySelector("textarea")
          ?.focus({ preventScroll: true });
      }
    };
  }, []);
  return (
    <li
      className="bg-muted flex max-w-full rounded-md sm:max-w-60"
      data-id={id}
      ref={chip}
    >
      <Button
        aria-label={`Edit question about ${about.lines}: ${text}`}
        className="min-w-0 shrink"
        onClick={onEdit}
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
        onClick={onRemove}
        size="icon-xs"
        title="Remove question"
        variant="ghost"
      >
        <XIcon />
      </Button>
    </li>
  );
};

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
      // A script on the page can submit a form in the user's name, so only the button and the keys draft.
      onSubmit={(event) => event.preventDefault()}
    >
      {questions.length > 0 ? (
        <ol
          aria-label="Questions"
          className="flex max-h-16 flex-wrap gap-1 overflow-y-auto"
        >
          {questions.map((question) => (
            <Chip
              key={question.id}
              onEdit={() => onEditQuestion(question)}
              onRemove={() => onRemove(question.id)}
              question={question}
            />
          ))}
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
          onClick={onDraft}
        >
          {isFailed ? "Try again" : nameDraft(questions.length)}
          <CornerDownLeftIcon className="opacity-70" />
        </Button>
      </div>
    </form>
  );
};
