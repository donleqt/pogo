import { useEffect, useEffectEvent, useRef, useState } from "react";
import { browser } from "wxt/browser";
import type { PageRequest, WorkerRequest } from "@/lib/ask";
import type { PullRequest } from "@/lib/page-context";
import type { QuestionList } from "@/lib/question-list";
import type { Agent, Look } from "@/lib/t3-code";

/** How long until Pogo looks again what the agent does, in milliseconds. */
const PAUSES = { asked: 3000, busy: 5000, quiet: 30_000 };

/** Which page the user is on: the code of the pull request, another page of it, or something else. */
export type View = "code" | "elsewhere" | "other";

/** Follows what the agent does in the thread of the pull request, and with the drafted questions, while the user looks. */
export const useAgent = (
  page: PullRequest,
  { draftedAt, isDrafted }: QuestionList,
  view: View
) => {
  /** The last look, and when that was. */
  const [seen, setSeen] = useState<(Look & { at: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isLooking = useRef<boolean>(false);
  /** Whether the connection changed during a look. */
  const isOutdated = useRef<boolean>(false);
  const isGone = useRef<boolean>(false);
  // The questions can be other ones by now, drafted in another tab.
  const answer =
    isDrafted && seen?.draftedAt === draftedAt ? (seen?.answer ?? null) : null;
  /** Whether the page still needs the answer. It takes a whole thread to find, so not for a page that does not show it. */
  const asks =
    view === "code" &&
    isDrafted &&
    draftedAt !== undefined &&
    // Until the user writes again, T3 Code can wake the agent with more of the answer.
    !(answer?.status === "done" && answer.isFinal);

  /** Shows what the agent does now, and says how long that holds. */
  const show = useEffectEvent((next: Look, asked: boolean) => {
    // What is known of an answer stays when the page did not ask for it.
    // One failed look does not take a finished answer away.
    const isKept =
      !next.answer ||
      (next.answer.status === "unsent" &&
        seen?.answer?.status === "done" &&
        seen.draftedAt === next.draftedAt);
    const { answer: found, draftedAt: foundFor } = isKept
      ? (seen ?? next)
      : next;
    setSeen({ ...next, answer: found, at: Date.now(), draftedAt: foundFor });
    if (asks && !(foundFor === draftedAt && found?.status === "done")) {
      // The page can hear of a draft during the look.
      return asked ? PAUSES.asked : 0;
    }
    const status = next.agent?.status;
    return status === "working" || status === "waiting" || status === "needsYou"
      ? PAUSES.busy
      : PAUSES.quiet;
  });

  const look = useEffectEvent(async () => {
    clearTimeout(timer.current);
    if (isLooking.current || document.hidden || view === "elsewhere") {
      return;
    }
    isLooking.current = true;
    const next: Look | null = await browser.runtime
      .sendMessage({ asks, page, type: "agent" } satisfies WorkerRequest)
      // Chrome can end the background script meanwhile, which says nothing about the connection.
      .catch(() => ({
        agent: seen?.agent ?? null,
        answer: asks ? { status: "unsent" } : null,
        draftedAt,
      }));
    isLooking.current = false;
    if (isGone.current) {
      return;
    }
    if (isOutdated.current) {
      isOutdated.current = false;
      look();
    } else if (next) {
      const pause = show(next, asks);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => look(), pause);
    } else {
      // Without a connection there is nothing to ask until Pogo hears of a new one.
      setSeen(null);
    }
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: another draft or another page is a reason to look at once
  useEffect(() => {
    look();
  }, [draftedAt, isDrafted, view]);

  useEffect(() => {
    isGone.current = false;
    const controller = new AbortController();
    const { signal } = controller;
    const lookNow = () => {
      look();
    };
    addEventListener("focus", lookNow, { signal });
    // A page the user goes back to was asleep.
    addEventListener("pageshow", lookNow, { signal });
    document.addEventListener("visibilitychange", lookNow, { signal });
    const follow = (request: PageRequest) => {
      if (request === "connection") {
        isOutdated.current = isLooking.current;
        look();
      }
    };
    browser.runtime.onMessage.addListener(follow);
    return () => {
      isGone.current = true;
      clearTimeout(timer.current);
      controller.abort();
      browser.runtime.onMessage?.removeListener(follow);
    };
  }, []);

  return { agent: seen?.agent ?? null, answer, at: seen?.at ?? 0 };
};

/** Loads the last thing the agent said, once the user wants to read it, and again only after another run. */
export const useReply = (
  page: PullRequest,
  agent: Agent | null,
  isOpen: boolean
) => {
  const [loaded, setLoaded] = useState<{
    /** Null when T3 Code did not give it. */
    reply: string | null;
    runId: string;
  } | null>(null);
  const wanted =
    isOpen && (agent?.status === "done" || agent?.status === "waiting")
      ? agent.runId
      : undefined;
  const isLoaded = useEffectEvent(
    () => loaded?.runId === wanted && loaded?.reply
  );
  useEffect(() => {
    if (!wanted) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      if (document.hidden || isLoaded()) {
        return;
      }
      const reply: string | null = await browser.runtime
        .sendMessage({
          page,
          runId: wanted,
          type: "reply",
        } satisfies WorkerRequest)
        .catch(() => null);
      // A later request can have the answer by now.
      if (!(signal.aborted || isLoaded())) {
        setLoaded({ reply, runId: wanted });
      }
    };
    load();
    // The agent can be done just after the user went to another tab.
    document.addEventListener("visibilitychange", load, { signal });
    return () => controller.abort();
  }, [page, wanted]);
  return loaded;
};
