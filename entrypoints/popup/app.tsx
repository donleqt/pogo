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
import type { Action } from "@/lib/actions";
import { asksQuestion, buildMessage } from "@/lib/actions";
import type { PullRequest } from "@/lib/page-context";
import { REVIEW_REQUESTS } from "@/lib/page-context";
import { refreshReviewCount } from "@/lib/review-count";
import { sendToThread } from "@/lib/thread-bridge";
import { QuestionBox } from "./question-box";

export const App = ({
  actions,
  page,
  savedReviewCount,
}: {
  actions: Action[];
  page: PullRequest | null;
  /** The number on the icon, or nothing. */
  savedReviewCount: string;
}) => {
  const [reviewCount, setReviewCount] = useState(savedReviewCount);
  useEffect(() => {
    refreshReviewCount().then(setReviewCount);
  }, []);

  return (
    <main className="flex w-72 flex-col gap-3 p-3">
      <header className="flex items-center gap-2">
        <img alt="" className="size-5" height={20} src={icon} width={20} />
        <h1 className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">
          {page ? `${page.owner}/${page.repo} #${page.number}` : "Pogo"}
        </h1>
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
          {actions.map((action, index) =>
            asksQuestion(action) ? (
              <QuestionBox
                action={action}
                focused={action === actions.find(asksQuestion)}
                key={action.label}
                labelled={actions.filter(asksQuestion).length > 1}
                page={page}
              />
            ) : (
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
            )
          )}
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
      <a
        className={buttonVariants({
          className: "text-muted-foreground",
          size: "sm",
          variant: "ghost",
        })}
        href={REVIEW_REQUESTS}
        rel="noreferrer"
        target="_blank"
      >
        Review requests
        {reviewCount ? (
          <Badge className="bg-red-600 text-white">{reviewCount}</Badge>
        ) : null}
      </a>
    </main>
  );
};
