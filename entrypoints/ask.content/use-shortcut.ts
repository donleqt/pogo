import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { WorkerRequest } from "@/lib/ask";

/** Asks for the keys that open the box, which the page cannot read. Without an answer the button only lacks the hint. */
export const readShortcut = (): Promise<string | undefined> =>
  browser.runtime
    .sendMessage("shortcut" satisfies WorkerRequest)
    .catch(() => undefined);

/** Follows the shortcut. Chrome does not say when it changes, so this asks again when the user comes back from changing it. */
export const useShortcut = (
  ctx: ContentScriptContext,
  saved: string | undefined
) => {
  const [shortcut, setShortcut] = useState(saved);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const update = async () => {
      if (ctx.isValid && document.visibilityState === "visible") {
        setShortcut(await readShortcut());
      }
    };
    // From another tab, or from another window.
    document.addEventListener("visibilitychange", update, { signal });
    addEventListener("focus", update, { signal });
    return () => controller.abort();
  }, [ctx]);
  return shortcut;
};
