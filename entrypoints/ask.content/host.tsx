import { cn } from "cn";
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { removePlaced } from "@/lib/page-context";

/** The elements Pogo draws in are the only ones on the page with such a name. */
const NAME = "pogo-";

export const isPogo = (event: Event) =>
  event
    .composedPath()
    .some(
      (target) => target instanceof Element && target.localName.startsWith(NAME)
    );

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

  useEffect(() => {
    const controller = new AbortController();
    for (const type of ["keydown", "keypress", "keyup"] as const) {
      // GitHub's shortcuts would take these keys for its own, and it listens before they get here.
      addEventListener(
        type,
        (event) => {
          if (event.composedPath().includes(host)) {
            event.stopImmediatePropagation();
          }
        },
        { capture: true, signal: controller.signal }
      );
    }
    return () => {
      controller.abort();
      removePlaced(host);
    };
  }, [host]);

  return host.shadowRoot
    ? createPortal(
        <div className={cn("pogo font-sans", isDark && "dark")}>
          {children}
        </div>,
        host.shadowRoot
      )
    : null;
};
