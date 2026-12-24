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

/** Asks for both at once, so closing the page cannot stop it halfway. */
export const turnOffReviewCount = () =>
  Promise.all([browser.alarms?.clearAll(), browser.permissions.remove(ACCESS)]);

/** Reads the number again and shows it on the icon, which is the only place that keeps it. */
export const refreshReviewCount = async () => {
  if (!(await isReviewCountOn())) {
    await browser.action.setBadgeText({ text: "" });
    return "";
  }
  // The popup and the background script take turns, so an older answer never replaces a newer one.
  return navigator.locks.request("review-count", async () => {
    await browser.action.setBadgeBackgroundColor({ color: "#e7000b" });
    await browser.action.setBadgeTextColor({ color: "#fff" });
    const count = await readReviewCount();
    // The user can turn the count off while GitHub answers.
    const text = count && (await isReviewCountOn()) ? String(count) : "";
    await browser.action.setBadgeText({ text });
    return text;
  });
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
