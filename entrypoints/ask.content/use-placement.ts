import { useEffect, useRef, useState } from "react";
import type { Place, Placed, Selection } from "@/lib/page-context";
import {
  findSelectedCode,
  isDark,
  markAsked,
  placeRows,
  readPickedLines,
  removePlaced,
} from "@/lib/page-context";
import type { QuestionList } from "@/lib/question-list";
import { isPogo } from "./host";

/** Names the mark on dragged lines while their box is open. The browser drops its own when the box takes the focus. */
export const MARK = "pogo-lines";

/** The bar, where a question's card is named by its id. */
export const BAR = "bar";

/** Keeps everything with its lines while GitHub redraws them, and off the page while GitHub drops those far away. */
export const usePlacement = (host: HTMLElement) => {
  const [dark, setDark] = useState(false);
  const elements = useRef(new Map<string, HTMLElement>());
  /** What gets the focus as soon as it is on the page, unless the user goes on before that. */
  const focusNext = useRef<string>(undefined);
  /** Whether the box has the focus, or gets it once its lines are back on the page. */
  const typing = useRef<boolean>(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const listener = { capture: true, signal };
    addEventListener(
      "pointerdown",
      (event) => {
        typing.current &&= isPogo(event);
        focusNext.current = undefined;
      },
      listener
    );
    addEventListener(
      "keydown",
      ({ key, target }) => {
        // Keys go to the body while GitHub redraws the lines. Anywhere else, the user went on without the box.
        typing.current &&=
          target === host || (target === document.body && key !== "Tab");
        focusNext.current = undefined;
      },
      listener
    );
    host.addEventListener(
      "focusin",
      () => {
        typing.current = true;
      },
      { signal }
    );
    host.addEventListener(
      "focusout",
      ({ relatedTarget }) => {
        // Nothing takes the focus when GitHub redraws the lines, so the box gets it back.
        typing.current &&= !relatedTarget;
      },
      { signal }
    );
    return () => {
      controller.abort();
      removePlaced(host);
      markAsked([]);
      CSS.highlights.delete(MARK);
    };
  }, [host]);

  return {
    elements: elements.current,
    focusNext,
    isDark: dark,
    place: ({
      box,
      list: { questions },
      marked,
      places,
    }: {
      box: Omit<Placed, "element"> | null;
      list: QuestionList;
      /** The lines a new question is about, while its box is open. */
      marked: Selection | null;
      places: Record<string, Place> | null;
    }) => {
      const wasTyping = typing.current;
      if (!box) {
        removePlaced(host);
      }
      placeRows([
        ...(box ? [{ ...box, element: host }] : []),
        ...questions.flatMap(({ about, id }) => {
          const element = elements.current.get(id);
          return element
            ? [
                {
                  at: places?.[id] === "here" ? "last" : "top",
                  element,
                  selection: about,
                } as const,
              ]
            : [];
        }),
      ]);
      markAsked(
        questions
          .filter(({ id }) => places?.[id] === "here")
          .map(({ about }) => about)
      );
      const bar = elements.current.get(BAR);
      if (bar && !bar.isConnected) {
        document.body.append(bar);
      }
      if (wasTyping && host.isConnected && document.activeElement !== host) {
        host.shadowRoot
          ?.querySelector("textarea")
          ?.focus({ preventScroll: true });
      }
      const next = elements.current.get(String(focusNext.current));
      if (next?.isConnected) {
        focusNext.current = undefined;
        next.shadowRoot
          ?.querySelector<HTMLElement>('[tabindex="-1"]')
          ?.focus({ preventScroll: true });
      }
      setDark(isDark());
      if (!marked || marked.link === readPickedLines()?.link) {
        CSS.highlights.delete(MARK);
        return;
      }
      CSS.highlights.set(
        MARK,
        new Highlight(
          ...findSelectedCode(marked).map((code) => {
            const range = new Range();
            range.selectNodeContents(code);
            return range;
          })
        )
      );
    },
    typing,
  };
};
