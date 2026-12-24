import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";
import type { PageRequest, WorkerRequest } from "@/lib/ask";
import { ASKED } from "@/lib/page-context";
import { App } from "./app";
import css from "./style.css?inline";
import { MARK } from "./use-placement";

/** What the page does to its own lines. None of it is meant for what happens in Pogo's elements. */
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
      `::highlight(${MARK}) { background: light-dark(#0969da33, #388bfd66) }
      [${ASKED}] { box-shadow: inset 3px 0 #6a44f8 }`
    );
    document.adoptedStyleSheets.push(mark);

    const answer = (
      request: PageRequest,
      _: unknown,
      reply: (isThere: boolean) => void
    ) => {
      if (request === "isThere") {
        reply(true);
      } else if (request === "stop") {
        ctx.abort();
      }
    };
    browser.runtime.onMessage.addListener(answer);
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
      browser.runtime.onMessage?.removeListener(answer);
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
        const style = new CSSStyleSheet();
        style.replaceSync(
          host.shadowRoot?.querySelector("style")?.textContent ?? ""
        );
        const root = createRoot(container);
        root.render(
          <App
            createHost={() => {
              const element = document.createElement("pogo-questions");
              element
                .attachShadow({ mode: "open" })
                .adoptedStyleSheets.push(style);
              for (const type of PAGE_EVENTS) {
                element.addEventListener(type, (event) =>
                  event.stopPropagation()
                );
              }
              return element;
            }}
            ctx={ctx}
            host={host}
            shortcut={shortcut}
          />
        );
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
