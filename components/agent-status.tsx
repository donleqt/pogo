import { cn } from "cn";
import type { Agent } from "@/lib/t3-code";

/** What the agent does, in the words every part of Pogo uses. */
export const AGENT_TEXT: Record<Agent["status"], string> = {
  done: "Answered",
  needsYou: "Needs you",
  stopped: "Stopped",
  waiting: "Waiting",
  working: "Working",
};

const DOTS: Record<Agent["status"], string> = {
  done: "bg-success",
  needsYou: "bg-warning",
  stopped: "bg-muted-foreground",
  // The blue of working, but still.
  waiting: "bg-info",
  working: "bg-info animate-pulse motion-reduce:animate-none",
};

export const AgentStatus = ({ status }: Pick<Agent, "status">) => (
  <span className="flex items-center gap-2">
    <span className={cn("size-2 shrink-0 rounded-full", DOTS[status])} />
    {AGENT_TEXT[status]}
  </span>
);
