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
import type { Selection } from "@/lib/page-context";
import {
  clearPickedLines,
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

/** Names the mark on dragged lines while their box is open. The browser drops its own when the box takes the focus. */
export const MARK = "pogo-lines";

/** Follows the selected lines and stays under the last one. `host` is the element it is drawn in. */
export const App = ({
  ctx,
  host,
}: {
  ctx: ContentScriptContext;
  host: HTMLElement;
}) => {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [step, setStep] = useState<"button" | "question" | "opened">("button");
  const [question, setQuestion] = useState("");
  const [dark, setDark] = useState(false);
  const [pressing, setPressing] = useState(false);
  const address = useRef(location.href);
  const asked = useRef<string>(undefined);
  const frame = useRef(0);
  const pressed = useRef<boolean>(false);
  const settled = useRef<boolean>(false);
  const typing = useRef<boolean>(false);

  const focusField = (options?: FocusOptions) =>
    host.shadowRoot?.querySelector("textarea")?.focus(options);

  /** Stays with the lines while GitHub redraws them, and leaves while GitHub drops those far away. */
  const place = useEffectEvent(() => {
    const wasTyping = typing.current;
    placeUnder(selection, host);
    if (wasTyping && host.isConnected && document.activeElement !== host) {
      focusField({ preventScroll: true });
    }
    if (!selection) {
      CSS.highlights.delete(MARK);
      return;
    }
    setDark(isDark());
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

  /** Reads which lines are selected. An open box stays until those are other lines. */
  const read = useEffectEvent(() => {
    // Without a selection, the file its address points at may still be loading.
    if (pressed.current || (settled.current && selection)) {
      return;
    }
    settled.current = true;
    const before = new URL(address.current);
    address.current = location.href;
    const page = readPage(location.href);
    if (page && page.url !== asked.current) {
      asked.current = page.url;
      setQuestion("");
    }
    const lines =
      page &&
      (readDraggedLines() ??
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
    }
  });

  const open = useEffectEvent(() => {
    if (!(selection && host.isConnected)) {
      return false;
    }
    setStep("question");
    focusField();
    return true;
  });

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
    const press = (event: Event, isDown: boolean) => {
      if (!isOwn(event)) {
        // The lines change until a drag ends.
        pressed.current = isDown;
        setPressing(isDown);
        typing.current = false;
        readAgain();
      }
    };
    addEventListener("pointerdown", (event) => press(event, true), listener);
    addEventListener("pointerup", (event) => press(event, false), listener);
    addEventListener("pointercancel", (event) => press(event, false), listener);
    document.addEventListener("selectionchange", readAgain, { signal });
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

  const page = readPage(location.href);
  if (!(selection && page)) {
    return null;
  }

  const draft = async () => {
    await browser.runtime.sendMessage({
      message: buildQuestion(selection, question),
      page,
    } satisfies WorkerRequest);
    finish(selection, question);
  };

  return (
    <div className={cn("pogo font-sans", dark && "dark")}>
      {step === "button" ? (
        <div className={cn("relative h-0", pressing && "invisible")}>
          <AskButton
            className="absolute right-9 bottom-0"
            onClick={() => open()}
          />
        </div>
      ) : (
        <div className="p-2">
          <AskBox
            drafted={step === "opened" ? "Opened in T3 Code" : undefined}
            lines={selection.lines}
            maxLength={MAX_MESSAGE_LENGTH - buildQuestion(selection, "").length}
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
            onReopen={draft}
            question={question}
          />
        </div>
      )}
    </div>
  );
};
