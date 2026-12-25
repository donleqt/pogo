import { cn } from "cn";
import type { MouseEvent, ReactNode } from "react";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { removePlaced } from "@/lib/page-context";
import { useKeys } from "./use-keys";

/** The elements Pogo draws in are the only ones on the page with such a name. */
const NAME = "pogo-";

export const isPogo = (event: Event) =>
  event
    .composedPath()
    .some(
      (target) => target instanceof Element && target.localName.startsWith(NAME)
    );

/** Keeps the second click of two from pressing a button or taking the focus, because the first was on what was here before. */
const ignoreSecondClick = (event: MouseEvent) => {
  if (
    event.detail > 1 &&
    event.target instanceof Element &&
    event.target.closest("button")
  ) {
    event.preventDefault();
    event.stopPropagation();
  }
};

/** Draws in an element of its own, so it can be anywhere on the page. It is in `elements` under its name, to be put there. */
export const Host = ({
  children,
  create,
  elements,
  isDark,
  name,
}: {
  children: ReactNode;
  create: () => HTMLElement;
  elements: Map<string, HTMLElement>;
  isDark: boolean;
  name: string;
}) => {
  const [host] = useState(create);
  useLayoutEffect(() => {
    elements.set(name, host);
    return () => {
      elements.delete(name);
    };
  }, [elements, host, name]);

  useKeys(() => host);
  useEffect(() => () => removePlaced(host), [host]);

  return host.shadowRoot
    ? createPortal(
        <div
          className={cn("pogo font-sans", isDark && "dark")}
          onClickCapture={ignoreSecondClick}
          onMouseDownCapture={ignoreSecondClick}
        >
          {children}
        </div>,
        host.shadowRoot
      )
    : null;
};
