import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { launchExtension } from "../../test/extension";
import { SESSION, startGitHub } from "../../test/github";

const FOUR_WAITING = /^Review requests\s*4$/u;
const HANDLE = /^Reorder /u;

const expectOrder = (settings: Page, labels: string[]) =>
  expect
    .poll(() =>
      settings
        .getByRole("button", { name: HANDLE })
        .evaluateAll((handles) =>
          handles.map(({ ariaLabel }) => ariaLabel?.replace("Reorder ", ""))
        )
    )
    .toEqual(labels);

test("uses edited actions in the popup, also after a restart", async () => {
  const profile = test.info().outputPath("profile");
  const first = await launchExtension({ profile });
  await first.tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const opened = first.context.waitForEvent("page");
  const { evaluate: firstPopup } = await first.openPopup();
  await expect
    .poll(() => firstPopup("Boolean(document.querySelector('button'))"))
    .toBe(true);
  await firstPopup("document.querySelector('button').click()");
  const settings = await opened;

  await settings.getByRole("button", { name: "Edit Babysit" }).click();
  await settings.getByLabel("Name").fill("Rebase");
  await settings.getByLabel("Message").fill("Rebase {url} & fix conflicts");
  await settings.getByRole("button", { name: "Save" }).click();
  await expectOrder(settings, [
    "Open thread",
    "Rebase",
    "Catch up",
    "Handle my comments",
    "Improve evidence",
  ]);
  await first.context.close();

  const second = await launchExtension({ profile });
  await second.tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const { evaluate: popup } = await second.openPopup();
  await expect
    .poll(() =>
      popup("document.querySelectorAll('main > div button')[1]?.innerText")
    )
    .toBe("Rebase");
  const thread = second.context.waitForEvent("page");
  await popup("document.querySelectorAll('main > div button')[1].click()");
  await expect(await thread).toHaveURL(
    "https://app.t3.codes/new?pr=octo-org/hello-world/123&prompt=Rebase%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123%20%26%20fix%20conflicts"
  );
  await second.context.close();
});

test("adds, moves, removes and restores actions", async () => {
  const { context, settingsUrl, tab } = await launchExtension();
  await tab.goto(settingsUrl);

  await tab.getByRole("button", { name: "Add action" }).click();
  await tab.getByLabel("Name").fill("Babysit");
  await tab.getByRole("button", { name: "Save" }).click();
  await expect(tab.getByText("Another action has this name.")).toBeVisible();
  await expect(tab.getByLabel("Name")).toBeFocused();
  await tab.getByLabel("Name").fill("Rebase");
  await expect(tab.getByText("Another action has this name.")).toBeHidden();
  await tab.getByLabel("Message").fill("Rebase {url}");
  await tab.getByRole("button", { name: "Save" }).click();
  await expectOrder(tab, [
    "Open thread",
    "Babysit",
    "Catch up",
    "Handle my comments",
    "Improve evidence",
    "Rebase",
  ]);

  await expect(tab.getByRole("button", { name: "Add action" })).toBeFocused();
  await tab.getByRole("button", { name: "Reorder Rebase" }).focus();
  await tab.keyboard.press("Space");
  await expect(
    tab.getByText("Rebase was moved over droppable area Rebase")
  ).toBeAttached();
  // A key pressed in the same frame as the pick-up is ignored, so press until it moves.
  await expect(async () => {
    await tab.keyboard.press("ArrowUp");
    await expect(
      tab.getByText("Rebase was moved over droppable area Improve evidence")
    ).toBeAttached({ timeout: 1000 });
  }).toPass();
  await tab.keyboard.press("Space");
  await expectOrder(tab, [
    "Open thread",
    "Babysit",
    "Catch up",
    "Handle my comments",
    "Rebase",
    "Improve evidence",
  ]);
  await expect(
    tab.getByRole("button", { name: "Reorder Rebase" })
  ).toBeFocused();

  await tab
    .getByRole("button", { name: "Reorder Catch up" })
    .dragTo(tab.getByRole("button", { name: "Reorder Open thread" }), {
      steps: 10,
    });
  const moved = [
    "Catch up",
    "Open thread",
    "Babysit",
    "Handle my comments",
    "Rebase",
    "Improve evidence",
  ];
  await expectOrder(tab, moved);
  await tab.reload();
  await expectOrder(tab, moved);

  await tab.getByRole("button", { name: "Remove Babysit" }).click();
  await tab.getByRole("button", { name: "Cancel" }).click();
  await expectOrder(tab, moved);
  await tab.getByRole("button", { name: "Remove Babysit" }).click();
  await tab.getByRole("button", { exact: true, name: "Remove" }).click();
  await expectOrder(
    tab,
    moved.filter((label) => label !== "Babysit")
  );

  await tab.getByRole("button", { name: "Restore defaults" }).click();
  await tab.getByRole("button", { exact: true, name: "Restore" }).click();
  await expectOrder(tab, [
    "Open thread",
    "Babysit",
    "Catch up",
    "Handle my comments",
    "Improve evidence",
  ]);

  await context.close();
});

test("opens the desktop app from the current tab", async () => {
  const {
    context,
    expectPopupClosed,
    openPopup,
    pressShortcut,
    settingsUrl,
    tab,
    worker,
  } = await launchExtension();
  await tab.goto(settingsUrl);

  await tab.getByRole("button", { name: "Edit Babysit" }).click();
  await tab.getByLabel("Message").fill("");
  await tab.getByRole("button", { name: "Save" }).click();
  await expect(
    tab.getByText("Opens the thread without a message.")
  ).toHaveCount(2);
  await expect(
    tab.getByRole("radio", { name: "T3 Code in the browser" })
  ).toBeChecked();
  await tab.getByRole("radio", { name: "T3 Code desktop app" }).click();
  await tab.reload();
  await expect(
    tab.getByRole("radio", { name: "T3 Code desktop app" })
  ).toBeChecked();

  await tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const { evaluate: popup } = await openPopup();
  await expect
    .poll(() =>
      popup("document.querySelectorAll('main > div button')[0]?.innerText")
    )
    .toBe("Open thread");
  // The link would start the real app, so this records the call instead.
  const record = `[globalThis.browser, chrome].filter(Boolean).every(({ tabs }) =>
    ["create", "update"].every((name) => {
      const save = (...args) => chrome.storage.local.set({ call: [name, ...args] });
      tabs[name] = save;
      return tabs[name] === save;
    })
  )`;
  const expectCall = async (url: string) => {
    await expect
      .poll(() =>
        worker.evaluate("chrome.storage.local.get('call').then((r) => r.call)")
      )
      .toEqual(["update", { url }]);
    await worker.evaluate("chrome.storage.local.remove('call')");
  };
  expect(await popup(record)).toBe(true);
  await popup("document.querySelectorAll('main > div button')[2].click()");
  await expectCall(
    "t3code://new?pr=octo-org/hello-world/123&prompt=Catch%20me%20up%20on%20this%20pull%20request%3A%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123"
  );
  await expectPopupClosed();

  expect(await worker.evaluate(record)).toBe(true);
  await pressShortcut();
  await expectCall("t3code://new?pr=octo-org/hello-world/123");

  await context.close();
});

test("turns the review count on and off", async () => {
  const github = await startGitHub();
  const {
    allowGitHub,
    context,
    expectBadge,
    expectPopupClosed,
    openPopup,
    settingsUrl,
    tab,
    worker,
  } = await launchExtension({ githubPort: github.port });
  await context.addCookies([SESSION]);
  await tab.goto(settingsUrl);
  const toggle = tab.getByRole("switch", {
    name: "Ask agent and review count",
  });
  const hasAccess = () =>
    worker.evaluate(
      `chrome.permissions.contains({ origins: ["https://github.com/*"] })`
    );

  const help = tab.getByText("The keyboard shortcut runs the first one");
  await expect(help).toHaveText("The keyboard shortcut runs the first one.");

  // Stands in for the user pressing Deny, which no test can click.
  await tab.evaluate("chrome.permissions.request = async () => false");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(await hasAccess()).toBe(false);
  expect(github.requests).toEqual([]);

  await allowGitHub();
  await tab.reload();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(help).toHaveText(
    "The keyboard shortcut runs the first one, unless you have lines selected."
  );
  await expectBadge("3");
  expect(new Set(github.requests)).toEqual(
    new Set([
      "GET /search?q=is%3Aopen+is%3Apr+archived%3Afalse+user-review-requested%3A%40me&type=pullrequests",
    ])
  );
  await tab.reload();
  await expect(toggle).toBeChecked();

  // The next alarm, without the wait.
  github.count = 12;
  expect(
    await worker.evaluate(
      "chrome.alarms.get('review-count').then((alarm) => alarm.periodInMinutes)"
    )
  ).toBe(5);
  await worker.evaluate(
    "chrome.alarms.create('review-count', { when: Date.now() })"
  );
  await expectBadge("12");

  github.count = 4;
  await tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const popup = await openPopup();
  await expect
    .poll(() => popup.evaluate("document.querySelector('a')?.innerText"))
    .toMatch(FOUR_WAITING);
  await expectBadge("4");
  await popup.evaluate("setTimeout(close)");
  await expectPopupClosed();

  await context.clearCookies();
  const signedOut = await openPopup();
  await expectBadge("");
  await expect
    .poll(() => signedOut.evaluate("document.querySelector('a')?.innerText"))
    .toBe("Review requests");
  await signedOut.evaluate("setTimeout(close)");
  await expectPopupClosed();

  await context.addCookies([SESSION]);
  await tab.goto(settingsUrl);
  await worker.evaluate(
    "chrome.alarms.create('review-count', { when: Date.now() })"
  );
  await expectBadge("4");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expectBadge("");
  expect(await hasAccess()).toBe(false);

  // Chrome's own settings can give and take the access while this page is open.
  await allowGitHub();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await worker.evaluate(
    `chrome.permissions.remove({ origins: ["https://github.com/*"] })`
  );
  await expect(toggle).not.toBeChecked();
  await expectBadge("");

  await context.close();
  github.close();
});
