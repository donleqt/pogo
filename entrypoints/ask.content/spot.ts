import type { Selection } from "@/lib/page-context";
import {
  findCode,
  LINE_MENU_WIDTH,
  readDraggedLines,
} from "@/lib/page-context";

/** Where the pointer let go, in the window. */
export interface Release {
  /** Whether it stayed in place, as in a triple click. */
  isClick: boolean;
  x: number;
  y: number;
}

/** A place next to the first or last selected line, in pixels from the bottom left of its code. */
export interface Spot {
  end: "first" | "last";
  left: number;
  top: number;
  width: number;
}

interface Point {
  left: number;
  top: number;
}

/** Far enough that the next click of a double or triple click misses the button. */
export const GAP = 8;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(value, max));

const getDistance = (y: number, { bottom, top }: DOMRect) =>
  Math.max(top - y, y - bottom, 0);

/** Chrome does not say the direction of a drag with the mouse. */
const isBackward = (selected = getSelection()) =>
  selected?.focusNode === selected?.getRangeAt(0).startContainer &&
  selected?.focusOffset === selected?.getRangeAt(0).startOffset;

/** Finds the end of the lines the pointer let go at, and the point there. */
const findTarget = (
  first: HTMLElement,
  last: HTMLElement,
  area: DOMRect,
  release: Release | null
) => {
  const from = first.getBoundingClientRect();
  const to = last.getBoundingClientRect();
  const isText = readDraggedLines() !== null;
  // A link elsewhere on the page can pick lines too.
  if (
    !(release && (isText || (release.y >= from.top && release.y <= to.bottom)))
  ) {
    return {
      isPart: false,
      isUp: false,
      line: to,
      x: to.left,
      y: to.bottom - GAP,
    };
  }
  const isUp =
    first === last
      ? isText && isBackward()
      : getDistance(release.y, from) < getDistance(release.y, to);
  const line = isUp ? from : to;
  return {
    // A drag ends at the pointer, so the text on its far side is not selected.
    isPart:
      isText && !release.isClick && release.x < line.right - LINE_MENU_WIDTH,
    isUp,
    line,
    x: isText ? clamp(release.x, line.left, line.right) : line.left,
    y: clamp(
      release.y,
      Math.max(area.top, 0),
      Math.min(area.bottom, innerHeight)
    ),
  };
};

/**
 * Finds the place for a button of this size, next to where the pointer let go.
 * Lines picked by their number, or without a pointer, get it at the start of
 * the code. Null while the lines are not on the page.
 */
export const findSpot = (
  { link }: Selection,
  { height, width }: DOMRect,
  release: Release | null
): Spot | null => {
  const last = findCode(link, "last");
  const table = last?.closest("table");
  if (!(last && table)) {
    return null;
  }
  const area = table.getBoundingClientRect();
  const { isPart, isUp, line, x, y } = findTarget(
    findCode(link, "first") ?? last,
    last,
    area,
    release
  );

  // Off the line when there is selected text or a menu on it.
  const below = isPart
    ? y + GAP
    : clamp(line.bottom, y + GAP, y + GAP + height);
  const above =
    (isPart ? y - GAP : clamp(line.top, y - GAP - height, y - GAP)) - height;
  const left = clamp(
    isUp ? x - width : x,
    line.left,
    Math.min(line.right, document.documentElement.clientWidth) - width
  );
  const nearest = { left, top: isUp ? above : below };
  const beside = {
    left: isUp ? x - GAP - width : x + GAP,
    top: y - height / 2,
  };
  // Further and further back, to come out from under a header that stays in view.
  const back = Array.from({ length: 12 }, (_, step) => ({
    left,
    top: isUp ? below + step * height : above - step * height,
  }));

  const isInColumn = (point: Point) =>
    point.left >= line.left &&
    point.left + width <= line.right &&
    point.top >= area.top &&
    point.top + height <= area.bottom;
  // Nothing of GitHub's covers it, and the window does not cut it off.
  const isInView = (point: Point) =>
    [point.left + 1, point.left + width - 1].every((cornerX) =>
      [point.top + 1, point.top + height - 1].every((cornerY) =>
        table.contains(document.elementFromPoint(cornerX, cornerY))
      )
    );
  const places = (
    isPart ? [nearest, beside, ...back] : [nearest, ...back, beside]
  ).filter(isInColumn);
  const place = places.find(isInView) ?? places[0] ?? nearest;
  return {
    end: isUp ? "first" : "last",
    left: place.left - line.left,
    top: place.top - line.bottom,
    width,
  };
};
