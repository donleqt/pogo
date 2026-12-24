import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { asksQuestion, buildMessage, getActions } from "../lib/actions";
import { getCurrentPage } from "../lib/page-context";
import { keepReviewCount, refreshReviewCount } from "../lib/review-count";
import { sendToThread } from "../lib/thread-bridge";

export default defineBackground(() => {
  browser.commands.onCommand.addListener(async () => {
    const page = await getCurrentPage();
    const [action] = await getActions(page);
    if (action && asksQuestion(action)) {
      await browser.action.openPopup();
    } else if (page && action) {
      await sendToThread(page, buildMessage(action, page));
    }
  });

  browser.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason === "install") {
      await browser.tabs.create({
        url: browser.runtime.getURL("/welcome.html"),
      });
    }
  });

  // An alarm wakes this script only if the listener is added as the script starts.
  browser.alarms?.onAlarm.addListener(refreshReviewCount);
  browser.runtime.onInstalled.addListener(keepReviewCount);
  browser.runtime.onStartup.addListener(keepReviewCount);
  browser.permissions.onAdded.addListener(keepReviewCount);
  browser.permissions.onRemoved.addListener(refreshReviewCount);
});
