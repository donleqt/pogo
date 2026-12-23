import { expect, test } from "@playwright/test";
import { CLASSIC_SPLIT, NEWER_UNIFIED } from "../../test/diff-page";
import { launchExtension } from "../../test/extension";

const FILES = "https://github.com/octo-org/hello-world/pull/123/files";
const LINK = "https://app.t3.codes/new?pr=octo-org/hello-world/123";
const SHIFT = 8;
const THREAD = /^https:\/\/app\.t3\.codes\//u;

test("jumps from a pull request to its thread", async () => {
  const { context, expectPopupClosed, openPopup, pressShortcut, tab } =
    await launchExtension();

  await tab.goto("https://github.com/octo-org/hello-world/issues/123");
  const { evaluate: emptyPopup } = await openPopup();
  await expect
    .poll(() => emptyPopup("document.body.innerText"))
    .toContain("Nothing to do here");
  const reviews = context.waitForEvent("page");
  await emptyPopup("setTimeout(() => document.querySelector('a').click())");
  const reviewTab = await reviews;
  await expect(reviewTab).toHaveURL(
    "https://github.com/pulls/review-requested"
  );
  await expectPopupClosed();
  await reviewTab.close();

  await tab.goto(FILES);
  const { evaluate: popup } = await openPopup();
  await expect
    .poll(() =>
      popup(
        "[...document.querySelectorAll('button')].map((button) => button.innerText || button.ariaLabel).join()"
      )
    )
    .toBe(
      "Settings,Open thread,Babysit,Catch up,Handle my comments,Improve evidence"
    );

  const opened = context.waitForEvent("page");
  await popup("document.querySelectorAll('button')[1].click()");
  const thread = await opened;
  await expect(thread).toHaveURL(LINK);
  await expectPopupClosed();
  await thread.close();

  const pressed = context.waitForEvent("page");
  await pressShortcut();
  await expect(await pressed).toHaveURL(LINK);

  await context.close();
});

/** Starts the browser with ways to show a diff and to read what the popup drafts. */
const launchDiff = async () => {
  const extension = await launchExtension();
  const { context, expectPopupClosed, tab } = extension;
  return {
    ...extension,
    /** Runs `send`, which acts in the popup, and returns the message it drafts. */
    getDraft: async (send: () => Promise<unknown>) => {
      const opened = context.waitForEvent("page");
      await send();
      const thread = await opened;
      await expect(thread).toHaveURL(THREAD);
      const message = new URL(thread.url()).searchParams.get("prompt");
      await expectPopupClosed();
      await thread.close();
      return message;
    },
    show: async (html: string, hash = "") => {
      await tab.goto("about:blank");
      await tab.unroute(`${FILES}?w=1`);
      await tab.route(`${FILES}?w=1`, (route) =>
        route.fulfill({ body: html, contentType: "text/html" })
      );
      await tab.goto(`${FILES}?w=1${hash}`);
    },
  };
};

test("asks about the lines selected in the diff", async () => {
  const { context, getDraft, openPopup, show, tab } = await launchDiff();
  const drag = async (
    from: string,
    to: string,
    position?: { x: number; y: number }
  ) => {
    // Dragging text that is already selected would move it.
    await tab.getByText("Description").click();
    await tab.getByText(from, { exact: true }).hover();
    await tab.mouse.down();
    await tab.getByText(to, { exact: true }).hover({ position });
    await tab.mouse.up();
  };
  /** Presses Enter in the box, or clicks the first action when there is none. */
  const runFirst = async () => {
    const popup = await openPopup();
    await expect
      .poll(() => popup.evaluate("document.querySelectorAll('button').length"))
      .toBeGreaterThan(1);
    return getDraft(
      (await popup.evaluate("document.activeElement.matches('textarea')"))
        ? popup.pressEnter
        : () => popup.evaluate("document.querySelectorAll('button')[1].click()")
    );
  };

  await show(CLASSIC_SPLIT);
  await drag("old 3", "old 1");
  expect(await runFirst()).toBe(
    `About src/first.ts, old lines 1-3: ${FILES}?w=1#diff-0aL1-L3\n\n`
  );
  await drag("new 12", "other new");
  expect(await runFirst()).toBe(
    `About src/first.ts, lines 12-13: ${FILES}?w=1#diff-0aR12-R13\n\n`
  );
  await tab.getByText("Description").click({ clickCount: 3 });
  expect(await runFirst()).toBeNull();

  await show(NEWER_UNIFIED);
  await drag("removed", "added");
  expect(await runFirst()).toBe(
    `About src/after.ts, old line 4 to new line 4: ${FILES}?w=1#diff-0bL4-R4\n\n`
  );
  await drag("removed", "added", { x: 0, y: 5 });
  expect(await runFirst()).toBe(
    `About src/after.ts, old line 4: ${FILES}?w=1#diff-0bL4\n\n`
  );
  await tab.getByText("added").click({ clickCount: 3 });
  expect(await runFirst()).toBe(
    `About src/after.ts, line 4: ${FILES}?w=1#diff-0bR4\n\n`
  );

  await show(NEWER_UNIFIED, "#diff-0bR4-R5");
  expect(await runFirst()).toBe(
    `About src/after.ts, lines 4-5: ${FILES}?w=1#diff-0bR4-R5\n\n`
  );

  await context.close();
});

test("types the question in the popup", async () => {
  const { context, getDraft, openPopup, pressShortcut, show, waitForPopup } =
    await launchDiff();

  await show(NEWER_UNIFIED, "#diff-0bR4-R5");
  await pressShortcut();
  const popup = await waitForPopup();
  await expect
    .poll(() => popup.evaluate("document.activeElement.placeholder"))
    .toBe("Ask about these lines");
  expect(await popup.evaluate("document.body.textContent")).toContain(
    "src/after.ts · lines 4-5"
  );
  await popup.type("Why keep {url}?");
  await popup.pressEnter(SHIFT);
  await popup.type("$& is odd");
  expect(await getDraft(popup.pressEnter)).toBe(
    `About src/after.ts, lines 4-5: ${FILES}?w=1#diff-0bR4-R5\n\nWhy keep {url}?\n$& is odd`
  );

  const full = await openPopup();
  await expect
    .poll(() => full.evaluate("document.activeElement.placeholder"))
    .toBe("Ask about these lines");
  await full.type("x".repeat(9000));
  expect((await getDraft(full.pressEnter))?.length).toBe(8000);

  await context.close();
});

test("keeps a saved list and boxes only its questions", async () => {
  const { context, getDraft, openPopup, settingsUrl, show, tab } =
    await launchDiff();
  await tab.goto(settingsUrl);
  await tab.evaluate(
    `chrome.storage.local.set({ actions: ${JSON.stringify([
      {
        appliesTo: "pull-request",
        label: "Ask",
        message: "About {file}, {lines}: {link}\n\n",
      },
      {
        appliesTo: "pull-request",
        label: "Note",
        message: "On {url}: {question}",
      },
    ])} })`
  );

  await show(NEWER_UNIFIED, "#diff-0bR4-R5");
  const popup = await openPopup();
  await expect
    .poll(() =>
      popup.evaluate("document.querySelectorAll('button')[1]?.innerText")
    )
    .toBe("Ask");
  expect(
    await getDraft(() =>
      popup.evaluate("document.querySelectorAll('button')[1].click()")
    )
  ).toBe(`About src/after.ts, lines 4-5: ${FILES}?w=1#diff-0bR4-R5\n\n`);

  await show(NEWER_UNIFIED);
  const note = await openPopup();
  await expect
    .poll(() => note.evaluate("document.activeElement.placeholder"))
    .toBe("Note");
  await note.type("ship it");
  expect(await getDraft(note.pressEnter)).toBe(
    "On https://github.com/octo-org/hello-world/pull/123: ship it"
  );

  await context.close();
});
