import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { buildMessage, getActions } from "../lib/actions";
import type { Draft } from "../lib/ask";
import { keepAsk, openAsk } from "../lib/ask";
import { readPage } from "../lib/page-context";
import { keepReviewCount, refreshReviewCount } from "../lib/review-count";
import { sendToThread } from "../lib/thread-bridge";

export default defineBackground(() => {
  browser.commands.onCommand.addListener(async (_, tab) => {
    const page = readPage(tab?.url);
    const [action] = await getActions(page);
    if (page && !(await openAsk(tab?.id)) && action) {
      await sendToThread(page, buildMessage(action, page));
    }
  });

  browser.runtime.onMessage.addListener(
    ({ message, page }: Draft, _, reply) => {
      sendToThread(page, message).then(() => reply());
      // Keeps the line open for the reply.
      return true;
    }
  );

  browser.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason === "install") {
      await browser.tabs.create({
        url: browser.runtime.getURL("/welcome.html"),
      });
    }
  });

  // An alarm wakes this script only if the listener is added as the script starts.
  browser.alarms?.onAlarm.addListener(refreshReviewCount);
  for (const event of [
    browser.runtime.onInstalled,
    browser.runtime.onStartup,
    browser.permissions.onAdded,
  ]) {
    event.addListener(() => {
      keepAsk();
      keepReviewCount();
    });
  }
  browser.permissions.onRemoved.addListener(() => {
    keepAsk();
    refreshReviewCount();
  });
});
