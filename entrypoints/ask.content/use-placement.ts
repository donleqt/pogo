import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Place, Placed, Selection } from "@/lib/page-context";
import {
  findChats,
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

/** The space between Pogo and GitHub's chat, in pixels. */
const GAP = 8;

/** What Pogo needs beside the chat, in pixels. */
const MIN_ROOM = 320;

/** Finds where Pogo goes next to GitHub's chat, from the right and the bottom. Null when there is no room for both. */
const findCorner = () => {
  const chat = findChats().find(({ isShown }) => isShown);
  if (!chat) {
    return {};
  }
  const { clientHeight, clientWidth } = document.documentElement;
  const { bottom, left, top } = chat.element.getBoundingClientRect();
  if (left - 2 * GAP >= MIN_ROOM) {
    return {
      // Beside the code, the chat goes down to the edge.
      bottom: Math.max(clientHeight - bottom, 0) || undefined,
      right: clientWidth - left + GAP,
    };
  }
  return chat.isSmall ? { bottom: clientHeight - top + GAP } : null;
};

/** Puts the box over the page. */
const placeOver = (host: HTMLElement) => {
  if (host.parentElement !== document.body) {
    removePlaced(host);
    document.body.append(host);
  }
};

/** Keeps everything with its lines while GitHub redraws them, and off the page while GitHub drops those far away. */
export const usePlacement = (host: HTMLElement) => {
  const [dark, setDark] = useState(false);
  const elements = useRef(new Map<string, HTMLElement>());
  /** The shapes of GitHub's chat, also those that are hidden now. */
  const watched = useRef(new WeakSet<Element>());
  /** Whether the bar's field gets the focus as soon as it is on the page, unless the user goes elsewhere before that. */
  const toField = useRef<boolean>(false);
  /** Whether the box has the focus, or gets it once its lines are back on the page. */
  const typing = useRef<boolean>(false);

  // Before the elements Pogo draws in listen, because those stop every key.
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const listener = { capture: true, signal };
    addEventListener(
      "pointerdown",
      (event) => {
        typing.current &&= isPogo(event);
        toField.current &&= isPogo(event);
      },
      listener
    );
    addEventListener(
      "keydown",
      (event) => {
        const { key, target } = event;
        // Keys go to the body while GitHub redraws the lines. Anywhere else, the user went on without the box.
        typing.current &&=
          target === host || (target === document.body && key !== "Tab");
        // Pogo takes keys until the list is saved.
        toField.current &&= isPogo(event) && key !== "Escape";
      },
      listener
    );
    addEventListener(
      "focusin",
      (event) => {
        toField.current &&= isPogo(event);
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

  /** Moves what is in the corner out of the way of GitHub's chat. Without room, the questions go over it. */
  const placeCorner = useEffectEvent(() => {
    const corner = findCorner();
    for (const element of [host, elements.current.get(BAR)]) {
      element?.style.setProperty(
        "--corner-right",
        corner?.right ? `${corner.right}px` : null
      );
      element?.style.setProperty(
        "--corner-bottom",
        corner?.bottom ? `${corner.bottom}px` : null
      );
      element?.style.setProperty(
        "--status-visibility",
        corner ? null : "hidden"
      );
      element?.style.setProperty("--corner-layer", corner ? null : "1000");
    }
  });
  const [observer] = useState(() => new ResizeObserver(() => placeCorner()));
  useEffect(() => {
    const controller = new AbortController();
    addEventListener("resize", () => placeCorner(), {
      signal: controller.signal,
    });
    return () => {
      controller.abort();
      observer.disconnect();
    };
  }, [observer]);
  /** Follows GitHub's chat when it opens and closes, or the user changes its size. */
  const followChat = () => {
    placeCorner();
    for (const { element } of findChats()) {
      if (!watched.current.has(element)) {
        watched.current.add(element);
        observer.observe(element);
      }
    }
  };

  const focusField = (bar: HTMLElement | undefined) => {
    const field = bar?.shadowRoot?.querySelector("textarea");
    if (toField.current && field) {
      toField.current = false;
      field.focus({ preventScroll: true });
      field.setSelectionRange(-1, -1);
    }
  };

  return {
    elements: elements.current,
    isDark: dark,
    place: ({
      box,
      list: { questions },
      marked,
      places,
    }: {
      /** `away` when the file it asks about is not on the page, so it goes over the page. */
      box: Omit<Placed, "element"> | "away" | null;
      list: QuestionList;
      /** The lines a new question is about, while its box is open. */
      marked: Selection | null;
      places: Record<string, Place> | null;
    }) => {
      const wasTyping = typing.current;
      if (box === "away") {
        placeOver(host);
      } else if (!box) {
        removePlaced(host);
      }
      placeRows([
        ...(box && box !== "away" ? [{ ...box, element: host }] : []),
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
      followChat();
      if (wasTyping && host.isConnected && document.activeElement !== host) {
        host.shadowRoot
          ?.querySelector("textarea")
          ?.focus({ preventScroll: true });
      }
      focusField(bar);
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
    toField,
    typing,
  };
};
