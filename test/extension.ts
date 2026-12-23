import type { CDPSession } from "@playwright/test";
import { chromium, expect } from "@playwright/test";

const EXTENSION = ".output/chrome-mv3";

const findPopup = async (browser: CDPSession) =>
  (await browser.send("Target.getTargets")).targetInfos.find(({ url }) =>
    url.endsWith("/popup.html")
  )?.targetId;

/** Clicks Pogo in the toolbar. Playwright has no page for a popup, so this returns a way to run code in it. */
const openPopup = async (browser: CDPSession, extensionId: string) => {
  const { targetInfos: tabs } = await browser.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  await browser.send("Extensions.triggerAction", {
    id: extensionId,
    targetId: tabs[0]?.targetId ?? "",
  });
  await expect.poll(() => findPopup(browser)).toBeDefined();
  const { sessionId } = await browser.send("Target.attachToTarget", {
    flatten: false,
    targetId: (await findPopup(browser)) ?? "",
  });

  return async (expression: string): Promise<unknown> => {
    const reply = new Promise<string>((done) => {
      browser.once("Target.receivedMessageFromTarget", ({ message }) =>
        done(message)
      );
    });
    await browser.send("Target.sendMessageToTarget", {
      message: JSON.stringify({
        id: 1,
        method: "Runtime.evaluate",
        params: { expression },
      }),
      sessionId,
    });
    return JSON.parse(await reply).result.result.value;
  };
};

/** Starts Chromium with the built extension. Reuse a profile folder to restart the same browser. */
export const launchExtension = async (profile = "") => {
  const context = await chromium.launchPersistentContext(profile, {
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      "--enable-unsafe-extension-debugging",
      // The routes below do not cover tabs the extension opens, so every host points at a closed local port.
      "--host-resolver-rules=MAP * 127.0.0.1:9",
    ],
    channel: "chromium",
  });
  await context.route("https://**/*", (route) => route.fulfill({ body: "" }));

  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const extensionId = new URL(worker.url()).host;
  const [tab] = context.pages();
  const browser = await context.browser()?.newBrowserCDPSession();
  if (!(tab && browser)) {
    throw new Error("The browser did not start");
  }

  return {
    closePopup: async (popup: Awaited<ReturnType<typeof openPopup>>) => {
      await popup("setTimeout(close)");
      await expect.poll(() => findPopup(browser)).toBeUndefined();
    },
    context,
    openPopup: () => openPopup(browser, extensionId),
    settingsUrl: `chrome-extension://${extensionId}/options.html`,
    tab,
  };
};
