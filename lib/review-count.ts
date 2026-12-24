import { browser } from "wxt/browser";
import { isOn } from "./access";
import { readReviewCount } from "./page-context";

/** Reads the number again and shows it on the icon, which is the only place that keeps it. */
export const refreshReviewCount = async () => {
  if (!(await isOn())) {
    await browser.action.setBadgeText({ text: "" });
    return "";
  }
  // The popup and the background script take turns, so an older answer never replaces a newer one.
  return navigator.locks.request("review-count", async () => {
    await browser.action.setBadgeBackgroundColor({ color: "#e7000b" });
    await browser.action.setBadgeTextColor({ color: "#fff" });
    const count = await readReviewCount();
    // The user can turn the switch off while GitHub answers.
    const text = count && (await isOn()) ? String(count) : "";
    await browser.action.setBadgeText({ text });
    return text;
  });
};

/** Refreshes now and every few minutes. */
export const keepReviewCount = async () => {
  if (await isOn()) {
    // Chrome has no `alarms` until the user turns the switch on.
    browser.alarms.onAlarm.addListener(refreshReviewCount);
    await browser.alarms.create("review-count", { periodInMinutes: 5 });
    await refreshReviewCount();
  }
};
