import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { isOn } from "../lib/access";
import { buildMessage, getActions } from "../lib/actions";
import type { WorkerRequest } from "../lib/ask";
import {
  changeQuestions,
  draftQuestions,
  forgetQuestions,
  keepAsk,
  keepQuestions,
  openAsk,
  readQuestions,
} from "../lib/ask";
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

  const answer = async (request: WorkerRequest) => {
    if (request === "isOn") {
      return isOn();
    }
    if (request === "shortcut") {
      return (await browser.commands.getAll()).find(
        ({ name }) => name === "run-first-action"
      )?.shortcut;
    }
    switch (request.type) {
      case "change":
        return changeQuestions(request.page, request.change);
      case "draft":
        await sendToThread(request.page, request.message);
        return true;
      case "draftList":
        return draftQuestions(request.page);
      default:
        return readQuestions(request.page);
    }
  };
  browser.runtime.onMessage.addListener((request: WorkerRequest, _, reply) => {
    answer(request).then(reply, () => reply(null));
    // Keeps the line open for the reply.
    return true;
  });

  browser.runtime.onStartup.addListener(forgetQuestions);
  browser.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason === "update") {
      await keepQuestions();
    }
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
