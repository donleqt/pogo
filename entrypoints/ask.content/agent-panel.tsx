import { cn } from "cn";
import { ChevronDownIcon, ExternalLinkIcon } from "lucide-react";
import type { RefObject } from "react";
import { AgentStatus } from "@/components/agent-status";
import { Button } from "@/components/ui/button";
import { nameTime } from "@/lib/agent-time";
import type { Agent } from "@/lib/t3-code";
import { Reply } from "./reply";

/** What the panel says when there is no answer to read. */
const SENTENCES = {
  needsYou: "The agent is waiting for you in T3 Code.",
  stopped: "The agent stopped before it finished.",
  working: "Its answer shows here when it is done.",
};

/** The status and how long it is so. */
export const AgentLine = ({ agent, at }: { agent: Agent; at: number }) => (
  <>
    <AgentStatus status={agent.status} />
    <span
      className={cn(
        "font-normal empty:hidden",
        agent.status === "needsYou" || "text-muted-foreground"
      )}
    >
      {nameTime(agent, at)}
    </span>
  </>
);

/** Both parts of the pill, which look like one. They do not move when pressed, because that would tear them apart. */
const PART =
  "relative h-9 text-popover-foreground focus-visible:z-10 active:not-aria-[haspopup]:translate-y-0";

/** The status in the corner, which opens the panel, with a button at its end that opens the thread. Only an agent that waits for the user stands out. */
export const AgentPill = ({
  agent,
  at,
  onOpen,
  onOpenThread,
  ref,
}: {
  agent: Agent;
  at: number;
  onOpen: () => void;
  onOpenThread: () => void;
  ref: RefObject<HTMLButtonElement | null>;
}) => {
  const color =
    agent.status === "needsYou"
      ? "border-warning dark:border-warning bg-[color-mix(in_oklab,var(--warning)_25%,var(--popover))] hover:bg-[color-mix(in_oklab,var(--warning)_35%,var(--popover))] dark:bg-[color-mix(in_oklab,var(--warning)_25%,var(--popover))] dark:hover:bg-[color-mix(in_oklab,var(--warning)_35%,var(--popover))]"
      : "bg-popover hover:bg-muted dark:bg-popover dark:hover:bg-muted";
  return (
    <div className="pointer-events-auto flex rounded-full shadow-lg">
      <Button
        className={cn(
          PART,
          "gap-2 rounded-l-full rounded-r-none border-r-0 pr-3 pl-3.5 font-semibold",
          color
        )}
        onClick={onOpen}
        ref={ref}
        size="sm"
        variant="outline"
      >
        <span className="sr-only">Agent: </span>
        <AgentLine agent={agent} at={at} />
      </Button>
      <Button
        aria-label="Open thread"
        className={cn(
          PART,
          "w-9 rounded-l-none rounded-r-full border-l-0 pr-0.5 before:absolute before:inset-y-2 before:left-0 before:w-px before:bg-current/20",
          agent.status === "needsYou" || "text-muted-foreground",
          color
        )}
        onClick={onOpenThread}
        size="icon-sm"
        title="Open thread"
        variant="outline"
      >
        <ExternalLinkIcon className="size-3.5" />
      </Button>
    </div>
  );
};

const Answer = ({ reply }: { reply: string | null | undefined }) => {
  if (reply) {
    return <Reply>{reply}</Reply>;
  }
  return reply === null
    ? "Open the thread to read its answer."
    : // Most answers are here before anyone could read this.
      "Loading its answer";
};

/** Shows the thread, the last thing the agent said there, and the user's own actions. */
export const AgentPanel = ({
  actions,
  agent,
  at,
  onClose,
  onOpenThread,
  ref,
  reply,
}: {
  actions: string[];
  agent: Agent;
  at: number;
  onClose: () => void;
  /** Opens the thread, with the message of an action when it names one. */
  onOpenThread: (action?: string) => void;
  ref: RefObject<HTMLElement | null>;
  /** Null when it could not be loaded, and nothing while it loads. */
  reply: string | null | undefined;
}) => (
  <section
    aria-label="Agent"
    className="bg-popover text-popover-foreground focus-visible:ring-ring/50 pointer-events-auto flex w-full max-w-100 flex-col overflow-hidden rounded-xl border text-left text-sm whitespace-normal shadow-lg outline-none focus-visible:ring-3"
    ref={ref}
    tabIndex={-1}
  >
    <div className="flex items-center gap-2 pt-2 pr-2 pl-3.5 font-semibold">
      <AgentLine agent={agent} at={at} />
      <Button
        aria-label="Make small"
        className="text-muted-foreground ml-auto"
        onClick={onClose}
        size="icon-sm"
        title="Make small"
        variant="ghost"
      >
        <ChevronDownIcon />
      </Button>
    </div>
    <p
      className="text-muted-foreground shrink-0 truncate pr-3.5 pb-2 pl-7.5 text-xs"
      title={agent.title}
    >
      {agent.title}
    </p>
    {/* biome-ignore lint/a11y/useSemanticElements: the panel around it is the section */}
    <div
      aria-label="Last answer"
      className="focus-visible:ring-ring/50 min-h-0 shrink-99999 overflow-y-auto overscroll-contain border-t px-3.5 py-3 wrap-anywhere outline-none focus-visible:ring-3 focus-visible:ring-inset"
      role="region"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a long answer scrolls with the arrow keys
      tabIndex={0}
    >
      {agent.status === "done" || agent.status === "waiting" ? (
        <Answer reply={reply} />
      ) : (
        SENTENCES[agent.status]
      )}
    </div>
    {/* Only in a very short window, once the answer has no more to give, the buttons scroll too. */}
    <div className="flex flex-wrap gap-2 overflow-y-auto overscroll-contain border-t p-2.5">
      <Button onClick={() => onOpenThread()} size="sm">
        Open thread
      </Button>
      {agent.status === "needsYou"
        ? null
        : actions.map((action) => (
            <Button
              className="h-auto min-h-7 max-w-full shrink wrap-anywhere whitespace-normal"
              key={action}
              onClick={() => onOpenThread(action)}
              size="sm"
              variant="outline"
            >
              {action}
            </Button>
          ))}
    </div>
  </section>
);
