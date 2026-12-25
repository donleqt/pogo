import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import {
  BASE,
  FILES,
  HEAD,
  launch,
  NEW_CODE,
  OLD_CODE,
  REPO,
} from "./ask-page";
import { buildChanges } from "./diff-page";

export const selectLine = async (tab: Page, line: string) => {
  // A click on selected text does not select it again.
  await tab.getByText("Description").click();
  await tab.getByText(line, { exact: true }).click({ clickCount: 3 });
};

/** Starts on a page, with ways to ask about its lines. */
export const start = async (
  html: string,
  options?: Parameters<typeof launch>[0]
) => {
  const extension = await launch(options);
  const { answer, answerFile, askButton, card, composer, field, show, tab } =
    extension;
  await show(FILES, html);
  /** Opens the box for a line and types, without sending it. */
  const type = async (line: string, text: string) => {
    await selectLine(tab, line);
    await askButton.click();
    await field.fill(text);
  };
  return {
    ...extension,
    /** Lets GitHub name the commits, and show the code the newer page has. */
    answerCommits: async () => {
      await answer(`${REPO}/pull/123/files`, buildChanges(BASE, [HEAD]));
      await answerFile(`${BASE}/src/before.ts`, OLD_CODE);
      await answerFile(`${HEAD}/src/after.ts`, NEW_CODE);
    },
    button: (name: string) => tab.getByRole("button", { exact: true, name }),
    type,
    /** Waits until the browser keeps this many exact links. */
    waitForExact: (count: number) =>
      expect
        .poll(
          async () =>
            (await readStored(extension)).split('"exact":[').length - 1
        )
        .toBe(count),
    /** Puts a question on the list. */
    add: async (line: string, text: string, lines: string) => {
      await type(line, text);
      await tab.keyboard.press("Enter");
      await expect(card(lines)).toBeVisible();
      await expect(composer).toBeFocused();
    },
  };
};

/** Everything the browser keeps, on disk and until it closes. */
export const readStored = async ({
  worker,
}: Pick<Awaited<ReturnType<typeof launch>>, "worker">) =>
  JSON.stringify(
    await worker.evaluate(
      "Promise.all([chrome.storage.local.get(), chrome.storage.session.get()])"
    )
  );

/** Keeps the list from changing until the returned function is called. */
export const holdList = async ({
  worker,
}: Pick<Awaited<ReturnType<typeof launch>>, "worker">) => {
  await worker.evaluate(
    `new Promise((held) => {
      navigator.locks.request("questions", () => {
        held();
        return new Promise((release) => { globalThis.release = release; });
      });
    })`
  );
  return () => worker.evaluate("globalThis.release()");
};
