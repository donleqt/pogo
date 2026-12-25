import { expect, test } from "@playwright/test";
import { NEWER_UNIFIED } from "../../test/diff-page";
import { launchExtension } from "../../test/extension";
import { startT3Code } from "../../test/t3-code";

const FILES = "https://github.com/octo-org/hello-world/pull/123/files";
const LINK = "https://app.t3.codes/new?pr=octo-org/hello-world/123";

test("jumps from a pull request to its thread", async () => {
  const { context, expectPopupClosed, openPopup, pressShortcut, tab } =
    await launchExtension();

  await tab.goto("https://github.com/octo-org/hello-world/issues/123");
  const { evaluate: emptyPopup } = await openPopup();
  await expect
    .poll(() => emptyPopup("document.body.innerText"))
    .toContain("Nothing to do here");
  expect(await emptyPopup("document.body.innerText")).not.toContain("Turn on");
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
      "Settings,Open thread,Babysit,Catch up,Handle my comments,Improve evidence,Turn on Ask agent"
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

test("turns on from the popup, also when Chrome's prompt closes it", async () => {
  const { allowGitHub, context, expectPopupClosed, openPopup, show, tab } =
    await launchExtension();
  await allowGitHub();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);

  const off = await openPopup();
  await expect
    .poll(() => off.evaluate("document.querySelector('footer')?.innerText"))
    .toBe("Review requests\nTurn on Ask agent");
  await expect(tab.getByRole("button", { name: "Ask agent" })).toHaveCount(0);
  await off.evaluate(
    "document.querySelector('footer button').click(); setTimeout(close)"
  );
  await expectPopupClosed();
  await expect(tab.getByRole("button", { name: "Ask agent" })).toBeVisible();

  const on = await openPopup();
  await expect
    .poll(() => on.evaluate("document.querySelector('footer')?.innerText"))
    .toBe("Review requests");
  expect(
    await on.evaluate(
      "document.querySelector('header').nextElementSibling.innerText"
    )
  ).toContain("Open thread");

  await context.close();
});

test("drops saved actions that used the selected lines or a question", async () => {
  const { context, openPopup, tab, worker } = await launchExtension();
  await worker.evaluate(
    `chrome.storage.local.set({ actions: ${JSON.stringify(
      [
        ["Rebase", "Rebase {url}"],
        [
          "Ask about these lines",
          "About {file}, {lines}: {link}\n\n{question}",
        ],
        ["Note", "{url}: {question}"],
        ["Open", ""],
      ].map(([label, message]) => ({
        appliesTo: "pull-request",
        label,
        message,
      }))
    )} })`
  );
  await tab.goto(FILES);
  const { evaluate: popup } = await openPopup();
  await expect
    .poll(() =>
      popup(
        "[...document.querySelectorAll('main > div button')].map((button) => button.innerText).join()"
      )
    )
    .toBe("Rebase,Open");
  await context.close();
});

test("shows what the agent does beside the pull request, once connected", async () => {
  const t3Code = await startT3Code();
  const { connect, context, expectPopupClosed, openPopup, tab } =
    await launchExtension({ t3Port: t3Code.port });
  t3Code.send("Hello");
  await tab.goto(FILES);
  const header = "document.querySelector('header')?.innerText";
  const off = await openPopup();
  await expect
    .poll(() => off.evaluate(header))
    .toBe("octo-org/hello-world #123");
  await off.evaluate("setTimeout(close)");
  await expectPopupClosed();
  expect(t3Code.requests).toEqual([]);

  await connect();
  await tab.bringToFront();
  const on = await openPopup();
  await expect
    .poll(() => on.evaluate(header))
    .toBe("octo-org/hello-world #123\nWorking");
  expect(
    await on.evaluate(
      "document.querySelector('header').nextElementSibling.innerText"
    )
  ).toContain("Open thread");
  await context.close();
  t3Code.close();
});
