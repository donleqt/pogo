import { useEffect, useEffectEvent, useRef, useState } from "react";
import { browser } from "wxt/browser";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { WorkerRequest } from "@/lib/ask";
import type { PullRequest, Selection } from "@/lib/page-context";
import {
  clearPickedLines,
  findExactLines,
  findPlace,
  findPosition,
  readLines,
} from "@/lib/page-context";
import { buildQuestion } from "@/lib/question-list";
import { MAX_MESSAGE_LENGTH } from "@/lib/thread-bridge";
import type { Lookup, useQuestions } from "./use-questions";
import { waitForCommits } from "./use-questions";
import { useSelection } from "./use-selection";

/** Follows a new question from the selected lines to its draft, or to the list. */
export const useNewQuestion = ({
  ctx,
  isEditing,
  onSelect,
  onUpdate,
  page,
  questions: { change, list, put },
}: {
  ctx: ContentScriptContext;
  /** Whether the box of a listed question is open instead. */
  isEditing: boolean;
  onSelect: () => void;
  onUpdate: () => void;
  page: PullRequest;
  questions: ReturnType<typeof useQuestions>;
}) => {
  const [step, setStep] = useState<"button" | "failed" | "opened" | "question">(
    "button"
  );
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
    (about: Selection) =>
      ctx.isValid &&
      (step === "question" || step === "failed") &&
      about === selection
  );

  /** Shows whether the draft opened, unless the user moved on to another question meanwhile. */
  const finish = useEffectEvent(
    (about: Selection, sent: string, isOpened: boolean) => {
      if (isAsking(about) && sent === text) {
        setStep(isOpened ? "opened" : "failed");
      }
    }
  );

  /** Closes the box of a question that is on the list now, unless it has another one by now. */
  const leave = useEffectEvent((about: Selection, added: string) => {
    if (added === text) {
      setText("");
    }
    if (about === selection) {
      close();
    }
  });

  return {
    ...button,
    /** Puts the question on the list. Resolves to false when that does not work. */
    add: async (about: Selection, id: string) => {
      const taken = lookup.current;
      // The user can open the box for other lines before the question is on the list.
      lookup.current = undefined;
      if (
        await put(
          "add",
          { about, id, position: findPosition(about), text },
          taken
        )
      ) {
        leave(about, text);
        return true;
      }
      if (isAsking(about)) {
        lookup.current ??= taken;
      }
      return false;
    },
    close,
    /** Drafts only this question. */
    draft: async (about: Selection) => {
      const found = await waitForCommits(
        lookup.current?.found ?? Promise.resolve(null)
      );
      // Closed, or Pogo turned off, while it waited.
      if (!isAsking(about)) {
        return;
      }
      const message = buildQuestion(found ?? [about], text);
      const isOpened = await browser.runtime
        .sendMessage({
          message:
            findPlace(about, found) === "here" &&
            message.length <= MAX_MESSAGE_LENGTH
              ? message
              : buildQuestion([about], text),
          page,
          type: "draft",
        } satisfies WorkerRequest)
        .catch(() => null);
      if (isOpened && list.isDrafted) {
        await change({ type: "clear" });
      }
      finish(about, text, Boolean(isOpened));
    },
    selection,
    setStep,
    setText,
    step,
    text,
  };
};
