import { expect, test } from "@playwright/test";
import { CLASSIC_SPLIT, NEWER_UNIFIED } from "../../test/diff-page";
import { launchExtension } from "../../test/extension";

const FILES = "https://github.com/octo-org/hello-world/pull/123/files";
const THREAD = /^https:\/\/app\.t3\.codes\//u;

test("jumps from a pull request to its thread", async () => {
  const { context, expectPopupClosed, openPopup, tab } =
    await launchExtension();

  await tab.goto("https://github.com/octo-org/hello-world/issues/123");
  const emptyPopup = await openPopup();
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
  const popup = await openPopup();
  await expect
    .poll(() =>
      popup(
        "[...document.querySelectorAll('button')].map((button) => button.innerText || button.ariaLabel).join()"
      )
    )
    .toBe(
      "Settings,Babysit,Open thread,Catch up,Handle my comments,Improve evidence"
    );

  const opened = context.waitForEvent("page");
  await popup("document.querySelectorAll('button')[1].click()");
  await expect(await opened).toHaveURL(
    "https://app.t3.codes/new?pr=octo-org/hello-world/123&prompt=Babysit%20this%20pull%20request%20until%20it%20is%20ready%20to%20merge%3A%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123"
  );

  await context.close();
});

test("asks about the lines selected in the diff", async () => {
  const { context, expectPopupClosed, openPopup, tab } =
    await launchExtension();
  const show = async (html: string, hash = "") => {
    await tab.goto("about:blank");
    await tab.unroute(`${FILES}?w=1`);
    await tab.route(`${FILES}?w=1`, (route) =>
      route.fulfill({ body: html, contentType: "text/html" })
    );
    await tab.goto(`${FILES}?w=1${hash}`);
  };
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
  /** Runs the first action and returns the message it drafts. */
  const runFirst = async () => {
    const popup = await openPopup();
    await expect
      .poll(() => popup("document.querySelectorAll('button').length"))
      .toBeGreaterThan(1);
    const opened = context.waitForEvent("page");
    await popup("document.querySelectorAll('button')[1].click()");
    const thread = await opened;
    await expect(thread).toHaveURL(THREAD);
    const message = new URL(thread.url()).searchParams.get("prompt");
    await expectPopupClosed();
    await thread.close();
    return message;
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
  expect(await runFirst()).toContain("Babysit");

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
