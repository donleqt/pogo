import { useEffect, useEffectEvent, useState } from "react";
import { browser } from "wxt/browser";
import type { WorkerRequest } from "@/lib/ask";
import type { PullRequest } from "@/lib/page-context";
import { readDiffPage } from "@/lib/page-context";
import type { QuestionList } from "@/lib/question-list";
import type { Answer } from "@/lib/t3-code";

/** How long until Pogo looks again what the agent does, in milliseconds. */
const PAUSE = 3000;

/** Waits until the user looks at the code of the pull request, where the answer shows. GitHub opens its other pages without a page load. */
const waitUntilSeen = async (
  page: PullRequest,
  signal: AbortSignal
): Promise<void> => {
  if (document.hidden || readDiffPage(location.href)?.url !== page.url) {
    await new Promise((done) => {
      const options = { once: true, signal };
      document.addEventListener("visibilitychange", done, options);
      navigation.addEventListener("currententrychange", done, options);
    });
    await waitUntilSeen(page, signal);
  }
};

/** Follows what the agent does with the drafted questions, until its answer is here. Null when there is nothing to follow. */
export const useAnswer = (page: PullRequest, list: QuestionList) => {
  const [seen, setSeen] = useState<{
    answer: Answer | null;
    draftedAt: number | undefined;
  } | null>(null);
  const { draftedAt } = list;
  // The questions can be other ones by now, drafted in another tab.
  const answer =
    list.isDrafted && seen?.draftedAt === draftedAt
      ? (seen?.answer ?? null)
      : null;

  /** Shows what the agent does now. Says whether Pogo has to look again. */
  const show = useEffectEvent((next: Answer | null) => {
    // An answer that is here stays, also when T3 Code is closed.
    if (answer?.status === "done" && next?.status === "unsent") {
      return false;
    }
    setSeen({ answer: next, draftedAt });
    return next !== null && next.status !== "done";
  });

  // The list is read again when the connection changes, so this starts over then too.
  useEffect(() => {
    if (!list.isDrafted) {
      setSeen(null);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const check = async () => {
      await waitUntilSeen(page, signal);
      if (signal.aborted) {
        return;
      }
      const next: Answer | null = await browser.runtime
        .sendMessage({ page, type: "answer" } satisfies WorkerRequest)
        // Chrome can end the background script meanwhile, which says nothing about the connection.
        .catch(() => ({ status: "unsent" }));
      if (!signal.aborted && show(next)) {
        setTimeout(check, PAUSE);
      }
    };
    check();
    return () => controller.abort();
  }, [list, page]);

  return answer;
};
