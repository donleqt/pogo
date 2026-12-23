import type { CDPSession } from "@playwright/test";
import { chromium, expect } from "@playwright/test";

const EXTENSION = ".output/chrome-mv3";

const findPopup = async (browser: CDPSession) =>
  (await browser.send("Target.getTargets")).targetInfos.find(({ url }) =>
    url.endsWith("/popup.html")
  )?.targetId;

/** Waits for the popup. Playwright has no page for one, so this returns ways to run code and press keys in it. */
const attachPopup = async (browser: CDPSession) => {
  await expect.poll(() => findPopup(browser)).toBeDefined();
  const { sessionId } = await browser.send("Target.attachToTarget", {
    flatten: false,
    targetId: (await findPopup(browser)) ?? "",
  });

  const send = async (method: string, params: object) => {
    const reply = new Promise<string>((done) => {
      browser.once("Target.receivedMessageFromTarget", ({ message }) =>
        done(message)
      );
    });
    await browser.send("Target.sendMessageToTarget", {
      message: JSON.stringify({ id: 1, method, params }),
      sessionId,
    });
    return JSON.parse(await reply).result;
  };

  return {
    evaluate: async (expression: string): Promise<unknown> =>
      (await send("Runtime.evaluate", { expression })).result.value,
    pressEnter: (modifiers = 0) =>
      send("Input.dispatchKeyEvent", {
        code: "Enter",
        key: "Enter",
        modifiers,
        text: "\r",
        type: "keyDown",
        windowsVirtualKeyCode: 13,
      }),
    type: (text: string) => send("Input.insertText", { text }),
  };
};

/** Clicks Pogo in the toolbar. */
const openPopup = async (browser: CDPSession, extensionId: string) => {
  const { targetInfos: tabs } = await browser.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  await browser.send("Extensions.triggerAction", {
    id: extensionId,
    targetId: tabs[0]?.targetId ?? "",
  });
  return attachPopup(browser);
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
    context,
    expectPopupClosed: () =>
      expect.poll(() => findPopup(browser)).toBeUndefined(),
    openPopup: () => openPopup(browser, extensionId),
    /** Presses Alt+P on the page. */
    pressShortcut: async () => {
      // A key pressed while the extension still starts is lost.
      await expect
        .poll(() => worker.evaluate("chrome.commands.onCommand.hasListeners()"))
        .toBe(true);
      await (await context.newCDPSession(tab)).send("Input.dispatchKeyEvent", {
        code: "KeyP",
        key: "p",
        modifiers: 1,
        // macOS ignores the shortcut without its own code for P.
        nativeVirtualKeyCode: 35,
        type: "rawKeyDown",
        windowsVirtualKeyCode: 80,
      });
    },
    settingsUrl: `chrome-extension://${extensionId}/options.html`,
    tab,
    waitForPopup: () => attachPopup(browser),
    worker,
  };
};
