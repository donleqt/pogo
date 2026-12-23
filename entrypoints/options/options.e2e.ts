import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { launchExtension } from "../../test/extension";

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
  const first = await launchExtension(profile);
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
    "Ask about these lines",
    "Open thread",
    "Rebase",
    "Catch up",
    "Handle my comments",
    "Improve evidence",
  ]);
  await first.context.close();

  const second = await launchExtension(profile);
  await second.tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const { evaluate: popup } = await second.openPopup();
  await expect
    .poll(() => popup("document.querySelectorAll('button')[2]?.innerText"))
    .toBe("Rebase");
  const thread = second.context.waitForEvent("page");
  await popup("document.querySelectorAll('button')[2].click()");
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
    "Ask about these lines",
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
    "Ask about these lines",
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
    "Ask about these lines",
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
    "Ask about these lines",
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
    .poll(() => popup("document.querySelectorAll('button')[1]?.innerText"))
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
  await popup("document.querySelectorAll('button')[3].click()");
  await expectCall(
    "t3code://new?pr=octo-org/hello-world/123&prompt=Catch%20me%20up%20on%20this%20pull%20request%3A%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123"
  );
  await expectPopupClosed();

  expect(await worker.evaluate(record)).toBe(true);
  await pressShortcut();
  await expectCall("t3code://new?pr=octo-org/hello-world/123");

  await context.close();
});
