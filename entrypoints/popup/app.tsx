import { cn } from "cn";
import { SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import icon from "@/assets/icon.svg";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { turnOn } from "@/lib/access";
import type { Action } from "@/lib/actions";
import { buildMessage } from "@/lib/actions";
import type { OwnRequest } from "@/lib/ask";
import type { PullRequest } from "@/lib/page-context";
import { REVIEW_REQUESTS } from "@/lib/page-context";
import { refreshReviewCount } from "@/lib/review-count";
import type { AgentStatus } from "@/lib/t3-code";
import { sendToThread } from "@/lib/thread-bridge";
import { useAccess } from "@/lib/use-access";

const AGENT = {
  done: { dot: "bg-success", text: "Finished" },
  needsYou: { dot: "bg-warning", text: "Needs you" },
  stopped: { dot: "bg-muted-foreground", text: "Stopped" },
  working: { dot: "bg-info", text: "Working" },
};

export const App = ({
  actions,
  page,
  savedOn,
  savedReviewCount,
}: {
  actions: Action[];
  page: PullRequest | null;
  savedOn: boolean;
  /** The number on the icon, or nothing. */
  savedReviewCount: string;
}) => {
  const on = useAccess(savedOn);
  const [reviewCount, setReviewCount] = useState(savedReviewCount);
  useEffect(() => {
    refreshReviewCount().then(setReviewCount);
  }, []);
  /** What the agent does in the thread of this pull request. Null without one, or when Pogo is not connected. */
  const [status, setStatus] = useState<Exclude<AgentStatus, "unsent"> | null>(
    null
  );
  useEffect(() => {
    if (page) {
      browser.runtime
        .sendMessage({ page, type: "agent" } satisfies OwnRequest)
        .then(setStatus, () => null);
    }
  }, [page]);

  return (
    <main className="flex w-72 flex-col gap-3 p-3">
      <header className="flex items-center gap-2">
        <img alt="" className="size-5" height={20} src={icon} width={20} />
        <h1 className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">
          {page ? `${page.owner}/${page.repo} #${page.number}` : "Pogo"}
        </h1>
        {status ? (
          <span className="flex items-center gap-2 text-sm" role="status">
            <span className={cn("size-2 rounded-full", AGENT[status].dot)} />
            {AGENT[status].text}
          </span>
        ) : null}
        <Button
          aria-label="Settings"
          onClick={() => browser.runtime.openOptionsPage()}
          size="icon-sm"
          variant="ghost"
        >
          <SettingsIcon />
        </Button>
      </header>
      {page && actions.length > 0 ? (
        <div className="flex flex-col gap-2">
          {actions.map((action, index) => (
            <Button
              className="h-auto min-h-9 py-1.5 wrap-anywhere whitespace-normal"
              key={action.label}
              onClick={async () => {
                await sendToThread(page, buildMessage(action, page));
                // Only a new tab closes the popup by itself.
                close();
              }}
              variant={index === 0 ? "default" : "outline"}
            >
              {action.label}
            </Button>
          ))}
        </div>
      ) : (
        <Empty className="p-4">
          <EmptyHeader>
            <EmptyTitle>
              {page ? "No actions" : "Nothing to do here"}
            </EmptyTitle>
            <EmptyDescription>
              {page
                ? "Add one to use it on this pull request."
                : "Open a pull request to use your actions."}
            </EmptyDescription>
          </EmptyHeader>
          {page ? (
            <EmptyContent>
              <Button onClick={() => browser.runtime.openOptionsPage()}>
                Add an action
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      )}
      <footer className="text-muted-foreground flex *:flex-1">
        <a
          className={buttonVariants({ size: "sm", variant: "ghost" })}
          href={REVIEW_REQUESTS}
          rel="noreferrer"
          target="_blank"
        >
          Review requests
          {reviewCount ? (
            <Badge className="bg-red-600 text-white">{reviewCount}</Badge>
          ) : null}
        </a>
        {page && !on ? (
          // Chrome's prompt can close the popup. The background script still hears the answer.
          <Button onClick={() => turnOn()} size="sm" variant="ghost">
            Turn on Ask agent
          </Button>
        ) : null}
      </footer>
    </main>
  );
};
