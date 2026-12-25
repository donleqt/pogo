import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { isOn } from "../lib/access";
import { buildMessage, getActions } from "../lib/actions";
import type { OwnRequest, WorkerRequest } from "../lib/ask";
import {
  changeQuestions,
  draftQuestions,
  forgetQuestions,
  keepAsk,
  keepQuestions,
  openAsk,
  readQuestions,
  tellAll,
} from "../lib/ask";
import { readPage } from "../lib/page-context";
import { keepReviewCount, refreshReviewCount } from "../lib/review-count";
import {
  checkConnection,
  connect,
  disconnect,
  isConnected,
  readAgent,
  readReply,
} from "../lib/t3-code";
import { sendToThread } from "../lib/thread-bridge";

export default defineBackground(() => {
  browser.commands.onCommand.addListener(async (_, tab) => {
    const page = readPage(tab?.url);
    const [action] = await getActions(page);
    if (page && !(await openAsk(tab?.id)) && action) {
      await sendToThread(page, buildMessage(action, page));
    }
  });

  /** Answers Pogo's own pages. A page on GitHub cannot reach the connection. */
  const answerOwn = async (request: OwnRequest) => {
    switch (request.type) {
      case "agent":
        return (await readAgent(request.page))?.agent?.status ?? null;
      case "checkConnection": {
        const state = await checkConnection();
        if (state === "ended") {
          await tellAll("connection");
        }
        return state;
      }
      case "isConnected":
        return isConnected();
      case "connect": {
        const result = await connect(request.invite);
        await tellAll("connection");
        return result;
      }
      default:
        await disconnect();
        await tellAll("connection");
        return true;
    }
  };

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
      case "actions":
        return (await getActions(request.page)).flatMap(({ label, message }) =>
          message ? [label] : []
        );
      case "agent":
        return readAgent(
          request.page,
          request.asks ? await readQuestions(request.page) : undefined
        );
      case "change":
        return changeQuestions(request.page, request.change);
      case "draftList":
        return draftQuestions(request.page);
      case "openThread": {
        const action = (await getActions(request.page)).find(
          ({ label }) => label === request.action
        );
        // The user can rename an action while a page still shows the old name.
        if (request.action && !action) {
          return false;
        }
        await sendToThread(
          request.page,
          action ? buildMessage(action, request.page) : ""
        );
        return true;
      }
      case "reply":
        return readReply(request.page, request.runId);
      default:
        return readQuestions(request.page);
    }
  };
  browser.runtime.onMessage.addListener((request, { origin }, reply) => {
    (origin === location.origin ? answerOwn(request) : answer(request)).then(
      reply,
      () => reply(null)
    );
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
