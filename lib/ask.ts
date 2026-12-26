import { browser } from "wxt/browser";
import { storage } from "wxt/utils/storage";
import { isOn } from "./access";
import type { PullRequest } from "./page-context";
import { GITHUB } from "./page-context";
import type { QuestionChange, QuestionList } from "./question-list";
import {
  buildDraft,
  changeList,
  getWaiting,
  NO_QUESTIONS,
} from "./question-list";
import { sendToThread } from "./thread-bridge";

const SCRIPT = {
  id: "ask",
  js: ["/content-scripts/ask.js" as const],
  matches: [GITHUB],
};

/**
 * What the background script tells the script on the page. `open` is answered
 * with whether it opened the box, and `isThere` with true. `changed` says that a
 * list of questions did, and `connection` that the one to T3 Code did.
 */
export type PageRequest =
  "changed" | "connection" | "isThere" | "open" | "stop";

/**
 * What the script on the page asks the background script. `isOn` is answered with
 * whether the switch is on, and `shortcut` with the keys that open the box, or
 * nothing when none are set. `actions` is answered with the names of the user's
 * actions that draft a message. `openThread` is answered with whether it opened,
 * with the message of the action it names. `agent` is answered with what the
 * agent does, also with the drafted questions when the page asks for that, and
 * `reply` with the last thing it said in a run. The rest is answered with the
 * list of questions, or null when it did not work.
 */
export type WorkerRequest =
  | "isOn"
  | "shortcut"
  | { change: QuestionChange; page: PullRequest; type: "change" }
  | { action?: string | undefined; page: PullRequest; type: "openThread" }
  | {
      page: PullRequest;
      type: "actions" | "draftList" | "read";
    }
  | { asks: boolean; page: PullRequest; type: "agent" }
  | { page: PullRequest; runId: string; type: "reply" };

/**
 * What Pogo's own pages ask the background script. `agent` is answered with what
 * the agent does, and the rest is about the connection to T3 Code.
 */
export type OwnRequest =
  | { invite: string; type: "connect" }
  | { page: PullRequest; type: "agent" }
  | { type: "checkConnection" | "disconnect" | "isConnected" };

const tell = (tabId: number, request: PageRequest) =>
  // Most tabs have no script to answer.
  browser.tabs.sendMessage(tabId, request).catch(() => false);

/** Opens the box on the page. Resolves to false when no lines are selected there. */
export const openAsk = async (tabId?: number) =>
  tabId !== undefined && (await tell(tabId, "open")) === true;

/** The lists of all pull requests, by address. On disk, because an update of Pogo empties what Chrome keeps in memory. */
const storedLists = storage.defineItem<Record<string, QuestionList>>(
  "local:questions",
  { fallback: {} }
);

/**
 * Whether the lists on disk may still be shown. Chrome forgets this when it
 * closes, so without it they are from before that. It also forgets this when the
 * user turns Pogo off there, and nothing tells the two apart, so that ends the
 * lists too. Ended lists are removed only when a pull request is loaded or Pogo
 * hears that Chrome started. An update before that can keep them until the next
 * start with Pogo on. `updated` is for lists that an update left, and `current`
 * for those checked since Chrome started.
 */
const storedState = storage.defineItem<"current" | "updated">(
  "session:questions"
);

export const tellAll = async (request: "changed" | "connection") => {
  for (const { id } of await browser.tabs.query({ url: GITHUB })) {
    if (id !== undefined) {
      tell(id, request);
    }
  }
};

const forgetLists = async () => {
  await storedLists.removeValue();
  await storedState.setValue("current");
};

/**
 * Changes the questions about a pull request and lets the open pages know. Only
 * the background script does this, one change at a time, so two tabs cannot
 * write over each other. The list stays until Chrome starts again, or Pogo is turned off there.
 */
const updateQuestions = (
  page: PullRequest,
  update: (list: QuestionList) => Promise<QuestionList> | QuestionList
) =>
  navigator.locks.request("questions", async () => {
    // A page can ask before Chrome says that it started.
    if (!(await storedState.getValue())) {
      await forgetLists();
    }
    // GitHub takes the names in any case.
    const { [page.url.toLowerCase()]: list = NO_QUESTIONS, ...others } =
      await storedLists.getValue();
    const next = await update(list);
    if (next !== list) {
      await storedLists.setValue(
        next.questions.length > 0 || next.note?.trim()
          ? { ...others, [page.url.toLowerCase()]: next }
          : others
      );
      await tellAll("changed");
    }
    return next;
  });

/** Keeps the lists when Pogo is updated. Call it before a page can ask for one. */
export const keepQuestions = () =>
  navigator.locks.request("questions", async () => {
    if (!(await storedState.getValue())) {
      await storedState.setValue("updated");
    }
  });

/** Forgets the lists when Chrome starts, but none from a page that was faster. */
export const forgetQuestions = () =>
  navigator.locks.request("questions", async () => {
    if ((await storedState.getValue()) !== "current") {
      await forgetLists();
      await tellAll("changed");
    }
  });

export const readQuestions = (page: PullRequest) =>
  updateQuestions(page, (list) => list);

export const changeQuestions = (page: PullRequest, change: QuestionChange) =>
  updateQuestions(page, (list) => changeList(list, change));

/** Drafts all waiting questions and their note in one message. The list stays as it is when that does not open. */
export const draftQuestions = (page: PullRequest) =>
  updateQuestions(page, async (list) => {
    if (getWaiting(list).questions.length === 0) {
      return list;
    }
    const draftedAt = Date.now();
    await sendToThread(page, buildDraft(list));
    return {
      ...list,
      draftedAt,
      draftedNote: list.note ?? "",
      isDrafted: true,
    };
  });

/** Runs the script on an open page, unless it is there. A second one would replace it, and lose what the user typed. */
const start = async (tabId: number) => {
  if (!(await tell(tabId, "isThere"))) {
    await browser.scripting.executeScript({
      files: SCRIPT.js,
      target: { tabId },
    });
  }
};

/**
 * Adds the script to GitHub's pages. Resolves to false when Chrome has it
 * already, which it does not list while it still starts.
 */
const register = async () => {
  try {
    await browser.scripting.registerContentScripts([SCRIPT]);
    return true;
  } catch (error) {
    if (String(error).includes(`Duplicate script ID '${SCRIPT.id}'`)) {
      return false;
    }
    throw error;
  }
};

/** Puts the script on GitHub's pages, or takes it away, to match the switch. Open tabs follow without a reload. */
export const keepAsk = () =>
  // One at a time, so turning the switch off and on again ends on.
  navigator.locks.request("ask", async () => {
    const on = await isOn();
    // Chrome keeps this over a restart, but forgets it when Pogo is updated.
    const [registered] = await browser.scripting.getRegisteredContentScripts({
      ids: [SCRIPT.id],
    });
    if (on === Boolean(registered)) {
      return;
    }
    if (on) {
      if (!(await register())) {
        return;
      }
    } else {
      await browser.scripting.unregisterContentScripts({ ids: [SCRIPT.id] });
    }
    // Listed only now, so a page that loads in the meantime is not missed.
    for (const { id } of await browser.tabs.query(on ? { url: GITHUB } : {})) {
      if (id !== undefined) {
        // Not waited for, because a sleeping tab answers only once it wakes up.
        (on ? start(id) : tell(id, "stop")).catch(() => null);
      }
    }
  });
