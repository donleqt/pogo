import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";
import type { PageRequest, WorkerRequest } from "@/lib/ask";
import { App, MARK } from "./app";
import css from "./style.css?inline";

/** What the page does to its own lines. None of it is meant for what happens in the box. */
const PAGE_EVENTS = [
  "click",
  "copy",
  "cut",
  "dblclick",
  "mousedown",
  "mouseover",
  "mouseup",
  "paste",
  "pointerdown",
  "pointerup",
];

export default defineContentScript({
  main: async (ctx) => {
    const mark = new CSSStyleSheet();
    mark.replaceSync(
      `::highlight(${MARK}) { background: light-dark(#0969da33, #388bfd66) }`
    );
    document.adoptedStyleSheets.push(mark);

    const stop = (request: PageRequest) => {
      if (request === "stop") {
        ctx.abort();
      }
    };
    browser.runtime.onMessage.addListener(stop);
    // A page the user goes back to was asleep, and missed being told to stop.
    ctx.addEventListener(window, "pageshow", async ({ persisted }) => {
      if (
        persisted &&
        ctx.isValid &&
        !(await browser.runtime.sendMessage("isOn" satisfies WorkerRequest))
      ) {
        ctx.abort();
      }
    });
    ctx.onInvalidated(() => {
      browser.runtime.onMessage?.removeListener(stop);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (sheet) => sheet !== mark
      );
    });

    // The page cannot read it. Without an answer the button only lacks the hint.
    const shortcut: string | undefined = await browser.runtime
      .sendMessage("shortcut" satisfies WorkerRequest)
      .catch(() => undefined);
    const ui = await createShadowRootUi(ctx, {
      anchor: "body",
      // It goes under the selected lines once there are some.
      append: () => undefined,
      css,
      isolateEvents: PAGE_EVENTS,
      name: "pogo-ask",
      onMount: (container, _, host) => {
        const root = createRoot(container);
        root.render(<App ctx={ctx} host={host} shortcut={shortcut} />);
        return root;
      },
      onRemove: (root) => root?.unmount(),
      position: "inline",
    });
    // The switch can turn off while this starts.
    if (ctx.isValid) {
      ui.mount();
    }
  },
  // Chrome adds it to GitHub once the user turns Pogo on, so it names no pages here.
  registration: "runtime",
});
