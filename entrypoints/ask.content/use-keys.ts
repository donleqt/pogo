import { useEffect, useEffectEvent } from "react";

/** What an input method sends for a key it takes, also when it has just ended a word. */
const COMPOSING = 229;

/** Keeps the keys pressed in an element from GitHub's shortcuts. `onKeyDown` gets them, but none that an input method takes. */
export const useKeys = (
  getElement: () => Element | null,
  onKeyDown?: (event: KeyboardEvent) => void
) => {
  const take = useEffectEvent((event: KeyboardEvent) => {
    const element = getElement();
    // A script on the page can send keys too, but they are not the user's.
    if (
      !(event.isTrusted && element && event.composedPath().includes(element))
    ) {
      return;
    }
    event.stopImmediatePropagation();
    if (
      event.type === "keydown" &&
      !event.isComposing &&
      event.keyCode !== COMPOSING
    ) {
      onKeyDown?.(event);
    }
  });
  useEffect(() => {
    const controller = new AbortController();
    for (const type of ["keydown", "keypress", "keyup"] as const) {
      // From the window down, because GitHub also listens before a key gets here.
      addEventListener(type, (event) => take(event), {
        capture: true,
        signal: controller.signal,
      });
    }
    return () => controller.abort();
  }, []);
};
