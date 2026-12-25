import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { QuestionChange, QuestionList } from "@/lib/question-list";

/** How long the user has to stop typing before the note is saved, in milliseconds. */
const PAUSE = 500;

/** Follows the note under the questions. What the user types here wins over another tab, until it is saved. */
export const useNote = (
  saved: string,
  change: (next: QuestionChange) => Promise<QuestionList | null>
) => {
  const [typed, setTyped] = useState<string | null>(null);
  /** The same, for a draft that starts before the next render. */
  const latest = useRef<string | null>(null);
  const setNote = (note: string | null) => {
    latest.current = note;
    setTyped(note);
  };

  /** Saves what was typed. Resolves to false when that does not work, or when one draft cannot hold it. */
  const saveNote = async (): Promise<boolean> => {
    const note = latest.current;
    if (note === null) {
      return true;
    }
    const isSaved = (await change({ note, type: "note" }))?.note === note;
    if (isSaved && latest.current !== note) {
      // The user typed on meanwhile.
      return saveNote();
    }
    if (isSaved) {
      setNote(null);
    }
    return isSaved;
  };

  const save = useEffectEvent(saveNote);
  useEffect(() => {
    if (typed !== null) {
      const timer = setTimeout(() => save(), PAUSE);
      return () => clearTimeout(timer);
    }
  }, [typed]);
  useEffect(() => {
    const controller = new AbortController();
    addEventListener("pagehide", () => save(), { signal: controller.signal });
    return () => {
      controller.abort();
      save();
    };
  }, []);

  return { note: typed ?? saved, saveNote, setNote };
};
