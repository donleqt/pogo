import { useEffect } from "react";
import { isPogo } from "./host";

/** Keeps the second click of two from pressing a button, selecting code or taking the focus, because the first can have changed what is under the pointer. */
export const useSecondClick = () =>
  useEffect(() => {
    const controller = new AbortController();
    const listener = { capture: true, signal: controller.signal };
    /** Whether the first click was on Pogo. */
    let isOurs = false;
    const ignore = (event: MouseEvent) => {
      const [target] = event.composedPath();
      if (
        isOurs &&
        event.detail > 1 &&
        // Two clicks in a text select a word.
        !(
          isPogo(event) &&
          target instanceof Element &&
          !target.closest("button")
        )
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    addEventListener(
      "mousedown",
      (event) => {
        if (event.detail < 2) {
          isOurs = isPogo(event);
        }
        ignore(event);
      },
      listener
    );
    addEventListener("click", ignore, listener);
    return () => controller.abort();
  }, []);
