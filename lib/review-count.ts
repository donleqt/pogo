import { browser } from "wxt/browser";
import { GITHUB, readReviewCount } from "./page-context";

/** The switch is this access itself, so removing it in Chrome's own settings turns the count off too. */
const ACCESS = {
  origins: [GITHUB],
  permissions: ["alarms" as const],
};

export const isReviewCountOn = () => browser.permissions.contains(ACCESS);

/** Resolves to whether the count is on. Chrome shows its prompt only when a click calls this directly. */
export const turnOnReviewCount = () => browser.permissions.request(ACCESS);

export const turnOffReviewCount = async () => {
  await browser.alarms?.clearAll();
  await browser.permissions.remove(ACCESS);
};

/** Reads the number again and shows it on the icon, which is the only place that keeps it. */
export const refreshReviewCount = async () => {
  const count = (await isReviewCountOn()) ? await readReviewCount() : null;
  // The user can turn the count off while GitHub answers.
  const text = count && (await isReviewCountOn()) ? String(count) : "";
  await browser.action.setBadgeBackgroundColor({ color: "#e7000b" });
  await browser.action.setBadgeTextColor({ color: "#fff" });
  await browser.action.setBadgeText({ text });
  return text;
};

/** Refreshes now and every few minutes. */
export const keepReviewCount = async () => {
  if (await isReviewCountOn()) {
    // Chrome has no `alarms` until the user turns the count on.
    browser.alarms.onAlarm.addListener(refreshReviewCount);
    await browser.alarms.create("review-count", { periodInMinutes: 5 });
    await refreshReviewCount();
  }
};
