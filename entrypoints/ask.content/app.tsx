import { cn } from "cn";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { browser } from "wxt/browser";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { PageRequest, WorkerRequest } from "@/lib/ask";
import { buildQuestion } from "@/lib/ask";
import type { ExactLines, Selection } from "@/lib/page-context";
import {
  areOnPage,
  clearPickedLines,
  findExactLines,
  findSelectedCode,
  isDark,
  placeUnder,
  readDraggedLines,
  readPage,
  readPickedLines,
  selectAgain,
} from "@/lib/page-context";
import { MAX_MESSAGE_LENGTH } from "@/lib/thread-bridge";
import { AskBox, AskButton } from "./ask-box";
import type { Release, Spot } from "./spot";
import { findSpot, GAP } from "./spot";

/** Names the mark on dragged lines while their box is open. The browser drops its own when the box takes the focus. */
export const MARK = "pogo-lines";

/** How long a draft waits for the exact commit, in milliseconds. */
const MAX_WAIT = 3000;

/** Follows the selected lines: the button next to the pointer, the box under the last line. `host` is the element it is drawn in. */
export const App = ({
  ctx,
  host,
  shortcut,
}: {
  ctx: ContentScriptContext;
  host: HTMLElement;
  shortcut: string | undefined;
}) => {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [step, setStep] = useState<"button" | "question" | "opened">("button");
  const [question, setQuestion] = useState("");
  const [dark, setDark] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const address = useRef(location.href);
  const asked = useRef<string>(undefined);
  const exact = useRef<Promise<ExactLines[] | null>>(undefined);
  const frame = useRef(0);
  const pressed = useRef<PointerEvent | null>(null);
  const released = useRef<Release | null>(null);
  /** Whether this press changed what is selected. A click on a button of GitHub's does not. */
  const reselected = useRef<boolean>(false);
  const sending = useRef<boolean>(false);
  const settled = useRef<boolean>(false);
  const typing = useRef<boolean>(false);

  const focusField = (options?: FocusOptions) =>
    host.shadowRoot?.querySelector("textarea")?.focus(options);

  /** Stays with the lines while GitHub redraws them, and leaves while GitHub drops those far away. */
  const place = useEffectEvent(() => {
    const wasTyping = typing.current;
    placeUnder(selection, host, step === "button" ? spot?.end : "last");
    if (wasTyping && host.isConnected && document.activeElement !== host) {
      focusField({ preventScroll: true });
    }
    if (!selection) {
      CSS.highlights.delete(MARK);
      return;
    }
    setDark(isDark());
    const button = host.shadowRoot?.querySelector("button");
    if (step === "button" && !spot && button && host.isConnected) {
      setSpot(
        findSpot(selection, button.getBoundingClientRect(), released.current)
      );
      released.current = null;
    }
    CSS.highlights.set(
      MARK,
      new Highlight(
        ...(step === "button" || selection.link === readPickedLines()?.link
          ? []
          : findSelectedCode(selection)
        ).map((code) => {
          const range = new Range();
          range.selectNodeContents(code);
          return range;
        })
      )
    );
  });
  useLayoutEffect(() => place());

  /** Drops the text typed on another pull request. */
  const forget = (url?: string) => {
    if (url && url !== asked.current) {
      asked.current = url;
      setQuestion("");
    }
  };

  /** Reads which lines are selected. An open box stays until those are other lines. */
  const read = useEffectEvent(() => {
    if (
      pressed.current ||
      (settled.current &&
        // Without one, the file its address points at may still be loading.
        selection &&
        // Dragged lines are no longer selected once GitHub redraws them, and no event says so.
        (step !== "button" ||
          selection.link === location.href ||
          !getSelection()?.isCollapsed))
    ) {
      return;
    }
    settled.current = true;
    setPressing(false);
    const before = new URL(address.current);
    address.current = location.href;
    const page = readPage(location.href);
    forget(page?.url);
    const dragged = page && readDraggedLines();
    const lines =
      page &&
      (dragged ??
        (step === "button" || before.href !== location.href
          ? readPickedLines()
          : null));
    if (
      lines
        ? lines.link !== selection?.link
        : step === "button" || before.pathname !== location.pathname
    ) {
      setSelection(lines);
      setStep("button");
      setSpot(null);
    } else if (dragged && reselected.current && released.current) {
      setSpot(null);
    }
  });

  const open = useEffectEvent(() => {
    if (!(selection && host.isConnected)) {
      return false;
    }
    // The shortcut does not unlock a question that is already drafted.
    if (step !== "opened") {
      setStep("question");
      focusField();
    }
    return true;
  });

  // The user types while GitHub answers, so a draft rarely waits.
  const isOpen = step !== "button";
  useEffect(() => {
    if (!(selection && isOpen)) {
      return;
    }
    const controller = new AbortController();
    exact.current = findExactLines(selection, controller.signal);
    return () => controller.abort();
  }, [isOpen, selection]);

  /** Whether the box still asks about these lines. */
  const isAsking = useEffectEvent(
    (about: Selection) =>
      ctx.isValid && step === "question" && about === selection
  );

  /** Shows that the draft opened, unless the user moved on to another question meanwhile. */
  const finish = useEffectEvent((sent: Selection, text: string) => {
    if (step === "question" && sent === selection && text === question) {
      setStep("opened");
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const listener = { capture: true, signal };
    const isOwn = (event: Event) => event.composedPath().includes(host);

    const update = () => {
      cancelAnimationFrame(frame.current);
      // Stops here for good once Pogo itself is updated or removed.
      frame.current = ctx.requestAnimationFrame(() => {
        read();
        place();
      });
    };
    const readAgain = () => {
      settled.current = false;
      update();
    };
    addEventListener(
      "pointerdown",
      (event) => {
        if (!isOwn(event)) {
          // The lines change until a drag ends.
          pressed.current = event;
          released.current = null;
          reselected.current = false;
          typing.current = false;
          setPressing(true);
        }
      },
      listener
    );
    addEventListener(
      "pointerup",
      (event) => {
        const { x, y } = event;
        released.current = pressed.current && {
          isClick:
            Math.hypot(x - pressed.current.x, y - pressed.current.y) < GAP / 2,
          x,
          y,
        };
        pressed.current = null;
        readAgain();
      },
      listener
    );
    addEventListener(
      "pointercancel",
      () => {
        pressed.current = null;
        readAgain();
      },
      listener
    );
    addEventListener(
      "keydown",
      () => {
        // What the keyboard selects is not where the pointer was.
        released.current = null;
      },
      listener
    );
    document.addEventListener(
      "selectionchange",
      () => {
        reselected.current = true;
        readAgain();
      },
      { signal }
    );
    navigation.addEventListener("currententrychange", readAgain, { signal });
    // GitHub can follow the system's theme.
    matchMedia("(prefers-color-scheme: dark)").addEventListener(
      "change",
      update,
      { signal }
    );
    host.addEventListener("focusin", () => {
      typing.current = true;
    });
    host.addEventListener("focusout", ({ relatedTarget }) => {
      // Nothing takes the focus when GitHub redraws the lines, so the box gets it back.
      typing.current &&= !relatedTarget;
    });

    const observer = new MutationObserver(update);
    observer.observe(document, { childList: true, subtree: true });

    const answer = (
      request: PageRequest,
      _: unknown,
      reply: (opened: boolean) => void
    ) => {
      if (request === "open") {
        reply(open());
      }
    };
    browser.runtime.onMessage.addListener(answer);
    update();

    return () => {
      controller.abort();
      observer.disconnect();
      browser.runtime.onMessage.removeListener(answer);
      placeUnder(null, host);
      CSS.highlights.delete(MARK);
    };
  }, [ctx, host]);

  // Not from the address, which can already be another pull request's.
  const page = readPage(selection?.link);
  if (!(selection && page)) {
    return null;
  }

  const draft = async () => {
    // A double click would draft it twice.
    if (sending.current) {
      return;
    }
    sending.current = true;
    try {
      const found = await Promise.race([
        exact.current,
        new Promise<null>((done) => {
          setTimeout(done, MAX_WAIT, null);
        }),
      ]);
      // Closed, or Pogo turned off, while it waited.
      if (!isAsking(selection)) {
        return;
      }
      const message = buildQuestion(found ?? [selection], question);
      if (
        await browser.runtime.sendMessage({
          message:
            found && areOnPage(found) && message.length <= MAX_MESSAGE_LENGTH
              ? message
              : buildQuestion([selection], question),
          page,
        } satisfies WorkerRequest)
      ) {
        finish(selection, question);
      }
    } finally {
      sending.current = false;
    }
  };

  return (
    <div className={cn("pogo font-sans", dark && "dark")}>
      {step === "button" ? (
        // Above the code around it, but under GitHub's headers.
        <div className={cn("relative z-1 h-0", pressing && "invisible")}>
          <div
            className="absolute flex"
            style={
              spot
                ? {
                    // A narrower window pushes it back into the code.
                    left: `max(0px, min(${spot.left}px, 100% - ${spot.width}px))`,
                    top: spot.top,
                  }
                : undefined
            }
          >
            <AskButton onClick={() => open()} shortcut={shortcut} />
          </div>
        </div>
      ) : (
        <div className="p-2">
          <AskBox
            drafted={step === "opened" ? "Opened in T3 Code" : undefined}
            lines={selection.lines}
            maxLength={
              MAX_MESSAGE_LENGTH - buildQuestion([selection], "").length
            }
            onChange={setQuestion}
            onClose={() => {
              setStep("button");
              typing.current = false;
              selectAgain(selection);
            }}
            onDone={() => {
              setQuestion("");
              setSelection(null);
              setStep("button");
              typing.current = false;
              clearPickedLines();
            }}
            onDraft={draft}
            onEdit={() => setStep("question")}
            onOpenThread={() =>
              browser.runtime.sendMessage({
                message: "",
                page,
              } satisfies WorkerRequest)
            }
            question={question}
          />
        </div>
      )}
    </div>
  );
};
