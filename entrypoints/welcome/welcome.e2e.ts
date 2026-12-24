import { expect, test } from "@playwright/test";
import { launchExtension } from "../../test/extension";
import { SESSION, startGitHub } from "../../test/github";

test("offers the review count after the install, not after an update", async () => {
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
    "See review requests at a glance"
  );
  await welcome.getByRole("button", { name: "Show review count" }).click();
  await expectBadge("3");
  await expect.poll(() => welcome.isClosed()).toBe(true);

  github.count = 5;
  await update();
  await expect(async () => {
    await tab.goto(settingsUrl);
    expect(await tab.evaluate("chrome.action.getBadgeText({})")).toBe("5");
  }).toPass({ timeout: 5000 });
  await expect(
    tab.getByRole("switch", { name: "Show review count" })
  ).toBeChecked();
  expect(context.pages()).toHaveLength(1);

  await context.close();
  github.close();
});

test("skips the review count", async () => {
  const { context, expectBadge, settingsUrl, tab, welcome } =
    await launchExtension({ keepWelcome: true });
  await welcome.getByRole("button", { name: "Skip for now" }).click();
  await expect.poll(() => welcome.isClosed()).toBe(true);
  await expectBadge("");
  await tab.goto(settingsUrl);
  await expect(
    tab.getByRole("switch", { name: "Show review count" })
  ).not.toBeChecked();
  await context.close();
});
