import { cn } from "cn";
import type { ReactNode } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { AGENT_TEXT } from "@/components/agent-status";
import type { WorkerRequest } from "@/lib/ask";
import type { PullRequest } from "@/lib/page-context";
import type { Agent } from "@/lib/t3-code";
import { AgentPanel, AgentPill } from "./agent-panel";
import { useReply } from "./use-agent";
import { useKeys } from "./use-keys";

/** The panel has room for this many of the user's own actions. */
const MAX_ACTIONS = 2;

/** The one place in the corner for all Pogo shows there, next to GitHub's own chat. */
export const CORNER =
  "fixed right-(--corner-right,var(--side)) bottom-(--corner-bottom,var(--side)) left-(--side) z-(--corner-layer,40) [--side:1rem] max-sm:[--side:0.5rem]";

/** Shows what the agent does as a small button that opens a panel, next to one that opens the thread. The questions take their place while there are any. */
export const AgentCorner = ({
  agent,
  at,
  children,
  onOpenThread,
  page,
  shows,
}: {
  agent: Agent | null;
  /** When Pogo last looked. */
  at: number;
  /** The bar for the questions. It is always there, also when it shows nothing. */
  children: ReactNode;
  onOpenThread: (action?: string) => void;
  page: PullRequest;
  /** What has the corner. `answer` is about drafted questions, and `nothing` leaves it to a box. */
  shows: "answer" | "nothing" | "questions" | "status";
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [actions, setActions] = useState<string[]>([]);
  const panel = useRef<HTMLElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  /** Whether the user opened or closed the panel, so the focus goes along. */
  const takesFocus = useRef<boolean>(false);
  const loaded = useReply(page, agent, isOpen);

  if (isOpen && (shows === "answer" || shows === "questions")) {
    setIsOpen(false);
  }

  const toggle = (opens: boolean) => {
    takesFocus.current = true;
    setIsOpen(opens);
  };
  // Here and not in the panel, because the element around it stops every key once it is on the page.
  useKeys(
    () => panel.current,
    (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        toggle(false);
      }
    }
  );
  useLayoutEffect(() => {
    if (takesFocus.current) {
      takesFocus.current = false;
      (isOpen ? panel : pill).current?.focus({ preventScroll: true });
    }
  }, [isOpen]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the user can change the actions, and Pogo looks again when they are back
  useEffect(() => {
    if (isOpen) {
      browser.runtime
        .sendMessage({ page, type: "actions" } satisfies WorkerRequest)
        .then(
          (labels: string[] | null) =>
            setActions((labels ?? []).slice(0, MAX_ACTIONS)),
          () => null
        );
    }
  }, [at, isOpen, page]);

  return (
    <div
      className={cn(
        CORNER,
        // Both answers grow up to this height, clear of the window's edges and GitHub's chat.
        "pointer-events-none flex max-h-[min(80%,100%-var(--corner-bottom,var(--side))-var(--side))] flex-col items-end justify-end gap-2",
        // The status makes way for GitHub's chat, but never what the user types in.
        shows === "status" && "[visibility:var(--status-visibility,visible)]"
      )}
    >
      <span className="sr-only" role="status">
        {agent && shows !== "answer"
          ? `Agent: ${AGENT_TEXT[agent.status]}`
          : null}
      </span>
      {agent && shows === "status" && isOpen ? (
        <AgentPanel
          actions={actions}
          agent={agent}
          at={at}
          onClose={() => toggle(false)}
          onOpenThread={onOpenThread}
          ref={panel}
          reply={loaded?.runId === agent.runId ? loaded.reply : undefined}
        />
      ) : null}
      {agent && shows === "status" && !isOpen ? (
        <AgentPill
          agent={agent}
          at={at}
          onOpen={() => toggle(true)}
          onOpenThread={() => onOpenThread()}
          ref={pill}
        />
      ) : null}
      {children}
    </div>
  );
};
