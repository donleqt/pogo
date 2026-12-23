import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { asksQuestion, buildMessage, getActions } from "../lib/actions";
import { getCurrentPage } from "../lib/page-context";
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
});
