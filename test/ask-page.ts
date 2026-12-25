import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { buildFilePage } from "./diff-page";
import { launchExtension } from "./extension";

export const FILES =
  "https://github.com/octo-org/hello-world/pull/123/files?w=1";
export const REPO = "https://github.com/octo-org/hello-world";
export const [BASE = "", FIRST = "", SECOND = "", HEAD = ""] = [
  "a",
  "b",
  "c",
  "d",
].map((digit) => digit.repeat(40));
/** What `NEWER_UNIFIED` shows, before and after the change. */
export const OLD_CODE = ["one", "two", "three", "removed", "kept"];
export const NEW_CODE = ["one", "two", "three", "added", "kept"];
const LINK = "https://app.t3.codes/new?pr=octo-org/hello-world/123";

/** Starts the browser with the switch on. */
export const launch = async (start?: Parameters<typeof launchExtension>[0]) => {
  const extension = await launchExtension(start);
  await extension.switchAccess(true);
  const { context, tab, worker } = extension;
  /** Runs code where Pogo's script on the page runs. */
  const runBesidePogo = (code: string) =>
    worker.evaluate(`
      chrome.tabs.query({ url: "https://github.com/*" }).then(([{ id }]) =>
        chrome.scripting.executeScript({ func: async () => { ${code} }, target: { tabId: id } })
      )
    `);
  return {
    ...extension,
    askButton: tab.getByRole("button", { name: "Ask agent" }),
    /** Answers with a file's code at a commit. */
    answerFile: (
      path: string,
      code: string[] | null,
      options?: Parameters<typeof buildFilePage>[1]
    ) =>
      extension.answer(
        `${REPO}/blob/${path}`,
        code && buildFilePage(code, options)
      ),
    /** The bar for the listed questions. */
    bar: tab.locator("pogo-questions [tabindex]:has([role=status])"),
    /** A listed question, by its lines. */
    card: (lines: string, page = tab) =>
      page.getByRole("group", { exact: true, name: `Question about ${lines}` }),
    /** The field under the listed questions. */
    composer: tab.getByRole("textbox", { name: "Add more" }),
    field: tab.getByRole("textbox", { name: "Ask about" }),
    /** Runs `send`, which acts on the page, and returns the message it drafts. */
    getDraft: async (send: () => Promise<unknown>) => {
      const opened = context.waitForEvent("page");
      await send();
      const thread = await opened;
      await expect(thread).toHaveURL((url) => url.href.startsWith(LINK));
      const message = new URL(thread.url()).searchParams.get("prompt");
      await thread.close();
      return message;
    },
    runBesidePogo,
    /** Stands in for another tab in front, which Playwright does not let the page notice. */
    setHidden: (isHidden: boolean) =>
      runBesidePogo(`
        Object.defineProperty(document, "hidden", { configurable: true, value: ${isHidden} });
        document.dispatchEvent(new Event("visibilitychange"));
      `),
    /** What the box says about its draft. */
    status: tab.locator("pogo-ask").getByRole("status"),
  };
};

/** Waits until Pogo runs on a new page. It has to see a drag from its start. */
export const waitForPogo = async (tab: Page, line: string) => {
  await tab.getByText(line, { exact: true }).selectText();
  await expect(tab.getByRole("button", { name: "Ask agent" })).toBeVisible();
};

export const drag = async (tab: Page, from: string, to: string) => {
  // Dragging text that is already selected would move it.
  await tab.getByText("Description").click();
  await tab.getByText(from, { exact: true }).hover();
  await tab.mouse.down();
  await tab.getByText(to, { exact: true }).hover();
  await expect(tab.getByRole("button", { name: "Ask agent" })).toHaveCount(0);
  await tab.mouse.up();
};
