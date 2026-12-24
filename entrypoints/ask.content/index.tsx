import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";
import type { PageRequest } from "@/lib/ask";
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

    const ui = await createShadowRootUi(ctx, {
      anchor: "body",
      // It goes under the selected lines once there are some.
      append: () => undefined,
      css,
      isolateEvents: PAGE_EVENTS,
      name: "pogo-ask",
      onMount: (container, _, host) => {
        const root = createRoot(container);
        root.render(<App ctx={ctx} host={host} />);
        return root;
      },
      onRemove: (root) => root?.unmount(),
      position: "inline",
    });
    ui.mount();

    const stop = (request: PageRequest) => {
      if (request === "stop") {
        ctx.abort();
      }
    };
    browser.runtime.onMessage.addListener(stop);
    ctx.onInvalidated(() => {
      browser.runtime.onMessage?.removeListener(stop);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (sheet) => sheet !== mark
      );
    });
  },
  // Chrome adds it to GitHub once the user turns Pogo on, so it names no pages here.
  registration: "runtime",
});
