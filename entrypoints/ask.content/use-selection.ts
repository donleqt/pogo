import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { ContentScriptContext } from "wxt/utils/content-script-context";
import type { PullRequest, Selection } from "@/lib/page-context";
import {
  readDraggedLines,
  readPage,
  readPickedLines,
} from "@/lib/page-context";
import { isPogo } from "./host";
import type { Release, Spot } from "./spot";
import { findSpot, GAP } from "./spot";

/** Follows the lines the user selects in the diff of a pull request, and the place for a button next to them. */
export const useSelection = ({
  ctx,
  isOpen,
  onSelect,
  onUpdate,
  page,
}: {
  ctx: ContentScriptContext;
  /** Whether a box is open. It stays until other lines are selected. */
  isOpen: boolean;
  /** Runs when lines are selected, or the user goes to another page. `isNew` when they are not the ones from before. */
  onSelect: (isNew: boolean) => void;
  /** Runs after the page may have changed. */
  onUpdate: () => void;
  page: PullRequest;
}) => {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [isPressing, setIsPressing] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const address = useRef(location.href);
  const frame = useRef(0);
  const pressed = useRef<PointerEvent | null>(null);
  const released = useRef<Release | null>(null);
  /** Whether this press changed what is selected. A click on a button of GitHub's does not. */
  const reselected = useRef<boolean>(false);
  const settled = useRef<boolean>(false);

  /** Whether the lines are the same as when they were read last. */
  const isSettled = () =>
    settled.current &&
    // Without one, the file its address points at may still be loading.
    selection &&
    // Dragged lines are no longer selected once GitHub redraws them, and no event says so.
    (isOpen ||
      selection.link === location.href ||
      !getSelection()?.isCollapsed);

  /** Reads which lines are selected. */
  const read = useEffectEvent(() => {
    if (pressed.current || isSettled()) {
      return;
    }
    settled.current = true;
    setIsPressing(false);
    const before = new URL(address.current);
    address.current = location.href;
    const isHere = readPage(location.href)?.url === page.url;
    const dragged = isHere ? readDraggedLines() : null;
    const lines =
      dragged ??
      (isHere && (!isOpen || before.href !== location.href)
        ? readPickedLines()
        : null);
    if (
      lines
        ? lines.link !== selection?.link
        : !isOpen || before.pathname !== location.pathname
    ) {
      setSelection(lines);
      setSpot(null);
      onSelect(true);
    } else if (dragged && reselected.current && released.current) {
      setSpot(null);
      onSelect(false);
    }
  });

  const update = useEffectEvent(() => {
    read();
    onUpdate();
  });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const listener = { capture: true, signal };

    const updateSoon = () => {
      cancelAnimationFrame(frame.current);
      // Stops here for good once Pogo itself is updated or removed.
      frame.current = ctx.requestAnimationFrame(() => update());
    };
    const readAgain = () => {
      settled.current = false;
      updateSoon();
    };
    addEventListener(
      "pointerdown",
      (event) => {
        if (!isPogo(event)) {
          // The lines change until a drag ends.
          pressed.current = event;
          released.current = null;
          reselected.current = false;
          setIsPressing(true);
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
    // The browser's own menu takes the rest of a click, so no "pointerup" follows.
    for (const type of ["contextmenu", "pointercancel"]) {
      addEventListener(
        type,
        () => {
          pressed.current = null;
          readAgain();
        },
        listener
      );
    }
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
      updateSoon,
      { signal }
    );
    const observer = new MutationObserver(updateSoon);
    observer.observe(document, { childList: true, subtree: true });
    updateSoon();

    return () => {
      controller.abort();
      observer.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [ctx]);

  return {
    /** Finds the place for a button once it is drawn. */
    findButtonSpot: (button: Element) => {
      if (selection && !spot) {
        setSpot(
          findSpot(selection, button.getBoundingClientRect(), released.current)
        );
        released.current = null;
      }
    },
    isPressing,
    selection,
    setSelection,
    spot,
  };
};
