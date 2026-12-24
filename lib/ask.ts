import { browser } from "wxt/browser";
import { isOn } from "./access";
import type { PullRequest, Selection } from "./page-context";
import { GITHUB } from "./page-context";

const SCRIPT = {
  id: "ask",
  js: ["/content-scripts/ask.js" as const],
  matches: [GITHUB],
};

/** What the background script tells the script on the page. `open` is answered with whether it opened the box. */
export type PageRequest = "open" | "stop";

/** What the script on the page asks the background script to draft. Answered with whether it opened. */
export interface Draft {
  message: string;
  page: PullRequest;
}

/**
 * What the script on the page tells the background script. `isOn` is answered
 * with whether the switch is on, and `shortcut` with the keys that open the box,
 * or nothing when none are set.
 */
export type WorkerRequest = Draft | "isOn" | "shortcut";

/** Names the lines and links to them, or to both ends when those have a link each. The code itself never goes in. */
export const buildQuestion = (about: Selection[], question: string) =>
  `About ${about.map(({ file, lines, link }) => `${file}, ${lines}: ${link}`).join(" to ")}\n\n${question.trim()}`;

const tell = (tabId: number, request: PageRequest) =>
  // Most tabs have no script to answer.
  browser.tabs.sendMessage(tabId, request).catch(() => false);

/** Opens the box on the page. Resolves to false when no lines are selected there. */
export const openAsk = async (tabId?: number) =>
  tabId !== undefined && (await tell(tabId, "open")) === true;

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
    const tabs = (await browser.tabs.query(on ? { url: GITHUB } : {})).flatMap(
      ({ id }) => id ?? []
    );
    if (on) {
      await browser.scripting.registerContentScripts([SCRIPT]);
    } else {
      await browser.scripting.unregisterContentScripts({ ids: [SCRIPT.id] });
    }
    // Not waited for, because a sleeping tab answers only once it wakes up.
    for (const tabId of tabs) {
      if (on) {
        browser.scripting
          .executeScript({ files: SCRIPT.js, target: { tabId } })
          .catch(() => null);
      } else {
        tell(tabId, "stop");
      }
    }
  });
