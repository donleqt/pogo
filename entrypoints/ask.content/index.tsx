import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { createShadowRootUi } from "wxt/utils/content-script-ui/shadow-root";
import { defineContentScript } from "wxt/utils/define-content-script";
import type { PageRequest, WorkerRequest } from "@/lib/ask";
import { ASKED } from "@/lib/page-context";
import { App } from "./app";
import css from "./style.css?inline";
import { MARK } from "./use-placement";
import { readShortcut } from "./use-shortcut";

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

/** Lets only the user press Pogo's buttons, and no script on the page. Assistive technology counts as the user. */
const takeOnlyUser = (root: ShadowRoot | null) =>
  root?.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { capture: true }
  );

export default defineContentScript({
  main: async (ctx) => {
    const mark = new CSSStyleSheet();
    mark.replaceSync(
      `::highlight(${MARK}) { background: light-dark(#0969da33, #388bfd66) }
      [${ASKED}] { box-shadow: inset 3px 0 #6a44f8 }`
    );
    document.adoptedStyleSheets.push(mark);

    /** Ends this script, unless the switch is on. A page that was asleep can hear late, or never, that it went off. */
    const stopIfOff = async () => {
      if (
        ctx.isValid &&
        !(await browser.runtime
          .sendMessage("isOn" satisfies WorkerRequest)
          .catch(() => false))
      ) {
        ctx.abort();
      }
    };
    const answer = (
      request: PageRequest,
      _: unknown,
      reply: (isThere: boolean) => void
    ) => {
      if (request === "isThere") {
        reply(true);
      } else if (request === "stop") {
        stopIfOff();
      }
    };
    browser.runtime.onMessage.addListener(answer);
    // A page the user goes back to missed being told to stop.
    ctx.addEventListener(window, "pageshow", ({ persisted }) => {
      if (persisted) {
        stopIfOff();
      }
    });
    ctx.onInvalidated(() => {
      browser.runtime.onMessage?.removeListener(answer);
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (sheet) => sheet !== mark
      );
    });

    const shortcut = await readShortcut();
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
        takeOnlyUser(host.shadowRoot);
        const root = createRoot(container);
        root.render(
          <App
            createHost={() => {
              const element = document.createElement("pogo-questions");
              const shadow = element.attachShadow({ mode: "open" });
              shadow.adoptedStyleSheets.push(style);
              // Before React listens there.
              takeOnlyUser(shadow);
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
