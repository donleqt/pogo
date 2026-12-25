import { expect, test } from "@playwright/test";
import { launchExtension } from "../../test/extension";
import { SESSION, startGitHub } from "../../test/github";

test("turns on after the install, and stays on after an update", async () => {
  const github = await startGitHub();
  const {
    allowGitHub,
    context,
    expectBadge,
    settingsUrl,
    tab,
    update,
    welcome,
  } = await launchExtension({ githubPort: github.port, keepWelcome: true });
  await context.addCookies([SESSION]);
  await allowGitHub();
  await expect(welcome.getByRole("heading")).toHaveText(
    "Ask about code where you read it"
  );
  await welcome.getByRole("button", { name: "Turn on" }).click();
  await expectBadge("3");
  await expect.poll(() => welcome.isClosed()).toBe(true);

  github.count = 5;
  await update();
  await expect(async () => {
    await tab.goto(settingsUrl);
    expect(await tab.evaluate("chrome.action.getBadgeText({})")).toBe("5");
  }).toPass({ timeout: 5000 });
  await expect(
    tab.getByRole("switch", { name: "Ask agent and review count" })
  ).toBeChecked();
  expect(context.pages()).toHaveLength(1);

  await context.close();
  github.close();
});

test("offers a line to try, then stays off when skipped", async () => {
  const { context, expectBadge, settingsUrl, tab, welcome } =
    await launchExtension({ keepWelcome: true });
  await welcome.getByRole("button", { name: "Ask agent" }).click();
  const field = welcome.getByRole("textbox", { name: "Ask about line 42" });
  await expect(field).toBeFocused();
  await field.fill("Why null?");
  await welcome.keyboard.press("Escape");
  await welcome.getByRole("button", { name: "Ask agent" }).click();
  await expect(field).toHaveValue("Why null?");
  await welcome.keyboard.press("ControlOrMeta+Enter");
  await expect(welcome.getByRole("status")).toHaveText(
    "On a pull request, this opens in T3 Code"
  );
  expect(context.pages()).toHaveLength(2);
  await welcome.getByRole("button", { name: "Done" }).click();
  await welcome.getByRole("button", { name: "Ask agent" }).click();
  await expect(field).toHaveValue("");
  await field.fill("Why null?");
  await welcome.keyboard.press("Enter");
  await expect(welcome.getByRole("status")).toHaveText(
    "On a pull request, Enter again opens this in T3 Code"
  );
  await welcome.getByRole("button", { name: "Done" }).click();
  await welcome.getByRole("button", { name: "Ask agent" }).click();
  await field.fill("Why null?");
  await welcome.getByRole("button", { name: "Cancel" }).click();
  await expect(field).toHaveCount(0);
  await welcome.getByRole("button", { name: "Ask agent" }).click();
  await expect(field).toHaveValue("");

  await Promise.all([
    welcome.waitForEvent("close"),
    // The page can close before the click reports back.
    welcome
      .getByRole("button", { name: "Skip for now" })
      .click()
      .catch(() => null),
  ]);
  await expectBadge("");
  await tab.goto(settingsUrl);
  await expect(
    tab.getByRole("switch", { name: "Ask agent and review count" })
  ).not.toBeChecked();
  await context.close();
});
