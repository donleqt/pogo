import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { PullRequest, Selection } from "@/lib/page-context";
import {
  clearPickedLines,
  findExactLines,
  findPlace,
  findPosition,
  readLines,
} from "@/lib/page-context";
import type { Lookup, useQuestions } from "./use-questions";
import { useSelection } from "./use-selection";

/** Follows a new question from the selected lines to the list. */
export const useNewQuestion = ({
  ctx,
  isEditing,
  onSelect,
  onTypedOn,
  onUpdate,
  page,
  questions: { put },
}: {
  ctx: ContentScriptContext;
  /** Whether the box of a listed question is open instead. */
  isEditing: boolean;
  onSelect: () => void;
  /** Takes what the user typed after the question while it was being saved. */
  onTypedOn: (rest: string) => void;
  onUpdate: () => void;
  page: PullRequest;
  questions: ReturnType<typeof useQuestions>;
}) => {
  const [step, setStep] = useState<"button" | "failed" | "question">("button");
  const [text, setText] = useState("");
  const lookup = useRef<Lookup | undefined>(undefined);
  const isOpen = step !== "button";
  const { selection, setSelection, ...button } = useSelection({
    ctx,
    isOpen: isOpen || isEditing,
    onSelect: (isNew) => {
      if (isNew) {
        setStep("button");
      }
      onSelect();
    },
    onUpdate,
    page,
  });

  // The user types while GitHub answers, so a draft rarely waits.
  useEffect(() => {
    if (!(selection && isOpen)) {
      return;
    }
    const controller = new AbortController();
    const started = {
      found: findExactLines(
        selection,
        AbortSignal.any([controller.signal, ctx.signal])
      ),
      shown: readLines(selection.link),
    };
    lookup.current = started;
    return () => {
      // A question on the list took it along.
      if (lookup.current === started) {
        controller.abort();
      }
    };
  }, [ctx, isOpen, selection]);

  const close = () => {
    setSelection(null);
    setStep("button");
    clearPickedLines();
  };

  /** Whether the box still asks about these lines. */
  const isAsking = useEffectEvent(
    (about: Selection) => ctx.isValid && isOpen && about === selection
  );

  /** Closes the box of a question that is on the list now, unless it has another one by now. Says no when the user corrected it meanwhile. */
  const leave = useEffectEvent((about: Selection, added: string) => {
    if (about !== selection) {
      if (added === text) {
        setText("");
      }
      return true;
    }
    close();
    if (!text.startsWith(added)) {
      return false;
    }
    setText("");
    if (text !== added) {
      onTypedOn(text.slice(added.length));
    }
    return true;
  });

  return {
    ...button,
    /** Puts the question on the list. Resolves to false when that does not work, and leaves the box at `otherwise`, or when the user corrected it meanwhile. */
    add: async (about: Selection, otherwise: "failed" | "question") => {
      const taken =
        findPlace(about, lookup.current?.shown) === "changed"
          ? // GitHub drew newer code while the box was open. The commit from before does not have it.
            { found: Promise.resolve(null), shown: readLines(about.link) }
          : lookup.current;
      // The user can open the box for other lines before the question is on the list.
      lookup.current = undefined;
      if (
        await put(
          "add",
          {
            about,
            id: crypto.randomUUID(),
            position: findPosition(about),
            text,
          },
          taken
        )
      ) {
        return leave(about, text);
      }
      if (isAsking(about)) {
        lookup.current ??= taken;
        setStep(otherwise);
      }
      return false;
    },
    close,
    selection,
    setStep,
    setText,
    step,
    text,
  };
};
