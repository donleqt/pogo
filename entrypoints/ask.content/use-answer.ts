import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import type { WorkerRequest } from "@/lib/ask";
import type { PullRequest } from "@/lib/page-context";
import type { QuestionList } from "@/lib/question-list";
import type { Answer } from "@/lib/t3-code";

/** How long until Pogo looks again what the agent does, in milliseconds. */
const PAUSE = 3000;

/** Waits until the user looks at the page. */
const waitUntilVisible = async (signal: AbortSignal) => {
  if (document.hidden) {
    await new Promise((done) => {
      document.addEventListener("visibilitychange", done, {
        once: true,
        signal,
      });
    });
  }
};

/** Follows what the agent does with the drafted questions, until its answer is here. Null when there is nothing to follow. */
export const useAnswer = (page: PullRequest, list: QuestionList) => {
  const [answer, setAnswer] = useState<Answer | null>(null);

  // The list is read again when the connection changes, so this starts over then too.
  useEffect(() => {
    if (!list.isDrafted) {
      setAnswer(null);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const check = async () => {
      await waitUntilVisible(signal);
      const next: Answer | null = await browser.runtime
        .sendMessage({ page, type: "answer" } satisfies WorkerRequest)
        .catch(() => null);
      if (signal.aborted) {
        return;
      }
      // An answer that is here stays, also when T3 Code is closed.
      setAnswer((last) =>
        last?.status === "done" && next?.status === "unsent" ? last : next
      );
      if (next && next.status !== "done") {
        setTimeout(check, PAUSE);
      }
    };
    check();
    return () => controller.abort();
  }, [list, page]);

  return list.isDrafted ? answer : null;
};
