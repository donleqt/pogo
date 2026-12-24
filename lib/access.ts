import { browser } from "wxt/browser";
import { GITHUB } from "./page-context";

/** The switch is this access itself, so removing it in Chrome's own settings turns Pogo's extras off too. */
const ACCESS = {
  origins: [GITHUB],
  permissions: ["alarms" as const],
};

/** Whether Pogo may ask on the page and count reviews. */
export const isOn = () => browser.permissions.contains(ACCESS);

/** Resolves to whether it is on. Chrome shows its prompt only when a click calls this directly. */
export const turnOn = () => browser.permissions.request(ACCESS);

/** Asks for both at once, so closing the page cannot stop it halfway. */
export const turnOff = () =>
  Promise.all([browser.alarms?.clearAll(), browser.permissions.remove(ACCESS)]);
