import { resolve } from "node:path";
import type { CDPSession, Page } from "@playwright/test";
import { chromium, expect } from "@playwright/test";

const EXTENSION = ".output/chrome-mv3";

const findPopup = async (browser: CDPSession) =>
  (await browser.send("Target.getTargets")).targetInfos.find(({ url }) =>
    url.endsWith("/popup.html")
  )?.targetId;

/** Waits for the popup. Playwright has no page for one, so this returns a way to run code in it. */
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
      // Chrome takes this for the user, who alone can turn Pogo on.
      (await send("Runtime.evaluate", { expression, userGesture: true })).result
        .value,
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

/**
 * Starts Chromium with the built extension. Reuse a profile folder to restart
 * the same browser. `githubPort` is where the extension's own requests to
 * GitHub go, and `t3Port` those to T3 Code, so no test reaches the one on this
 * computer. Each start installs Pogo anew, which opens its welcome page. That
 * page is closed unless `keepWelcome` is set.
 */
export const launchExtension = async ({
  githubPort = 9,
  keepWelcome = false,
  profile = "",
  t3Port = 9,
} = {}) => {
  const context = await chromium.launchPersistentContext(profile, {
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      "--enable-unsafe-extension-debugging",
      // The routes below do not cover tabs the extension opens, so every other host points at a closed local port.
      `--host-resolver-rules=MAP github.com 127.0.0.1:${githubPort}, MAP 127.0.0.1:3773 127.0.0.1:${t3Port}, MAP * 127.0.0.1:9`,
      "--ignore-certificate-errors",
    ],
    channel: "chromium",
    // Playwright turns off what keeps a page alive for the back button.
    ignoreDefaultArgs: ["--disable-back-forward-cache"],
  });
  await context.route(
    // The search is left to `githubPort`, so it carries the browser's own cookies.
    ({ pathname, protocol }) => protocol === "https:" && pathname !== "/search",
    (route) => route.fulfill({ body: "" })
  );

  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const extensionId = new URL(worker.url()).host;
  const [tab] = context.pages();
  const browser = await context.browser()?.newBrowserCDPSession();
  if (!(tab && browser)) {
    throw new Error("The browser did not start");
  }

  const isWelcome = (page: Page) => page.url().endsWith("/welcome.html");
  const welcome =
    context.pages().find(isWelcome) ??
    (await context.waitForEvent("page", isWelcome));
  if (!keepWelcome) {
    await welcome.close();
  }

  const settingsUrl = `chrome-extension://${extensionId}/options.html`;
  /** Gives Pogo access to GitHub from Chrome's own settings, so its prompt, which no test can click, does not show. */
  const allowGitHub = async () => {
    const settings = await context.newPage();
    await settings.goto("chrome://extensions");
    await settings.evaluate(
      `chrome.developerPrivate.addHostPermission("${extensionId}", "https://github.com/*")`
    );
    await settings.close();
  };

  return {
    /** Connects Pogo to T3 Code in the settings, in a tab of its own. */
    connect: async (code = "ABCDEFGH2345") => {
      const settings = await context.newPage();
      await settings.goto(settingsUrl);
      await settings
        .getByRole("switch", { name: "Answers from T3 Code" })
        .click();
      await settings.getByLabel("Code from T3 Code").fill(code);
      await settings.keyboard.press("Enter");
      await expect(settings.getByText("Connected")).toBeFocused();
      await settings.close();
    },
    allowGitHub,
    /** Answers the page's own requests for an address, as GitHub would. Nothing there is a 404. */
    answer: (
      address: string,
      body: string | object | null,
      { wait }: { wait?: Promise<unknown> } = {}
    ) =>
      context.route(address, async (route) => {
        await wait;
        await route.fulfill({
          body: typeof body === "string" ? body : JSON.stringify(body),
          status: body === null ? 404 : 200,
        });
      }),
    context,
    expectBadge: (text: string) =>
      expect
        .poll(() => worker.evaluate("chrome.action.getBadgeText({})"))
        .toBe(text),
    expectPopupClosed: () =>
      expect.poll(() => findPopup(browser)).toBeUndefined(),
    /** Lets the next tab not open, as while the user drags one. */
    failNextTab: () =>
      worker.evaluate(`
        self.create = chrome.tabs.create;
        chrome.tabs.create = async () => {
          chrome.tabs.create = self.create;
          throw new Error("Tabs cannot be edited right now");
        };
      `),
    /**
     * Lets the tab hear nothing until it is released, like one that Chrome froze.
     * Chrome freezes no tab here, because Playwright keeps them all visible.
     */
    holdTab: async () => {
      const held = Promise.withResolvers<null>();
      await tab.route("**/held", async (route) => {
        await held.promise;
        await route.fulfill({ body: "" });
      });
      const asked = tab.waitForRequest("**/held");
      // The page stands still until this is answered.
      const released = tab.evaluate(() => {
        const request = new XMLHttpRequest();
        request.open("GET", "/held", false);
        request.send();
      });
      await asked;
      return () => {
        held.resolve(null);
        return released;
      };
    },
    /**
     * Holds Pogo while the switch turns on, just before or after Chrome starts to
     * add the script to new pages. `reached` waits for that point, and `release`
     * goes on.
     */
    holdSwitchOn: async (when: "after" | "before") => {
      await worker.evaluate(`
        self.held = Promise.withResolvers();
        self.register = chrome.scripting.registerContentScripts;
        chrome.scripting.registerContentScripts = async (scripts) => {
          chrome.scripting.registerContentScripts = self.register;
          ${when === "after" ? "await self.register(scripts);" : ""}
          self.isHeld = true;
          await self.held.promise;
          ${when === "before" ? "await self.register(scripts);" : ""}
        };
      `);
      return {
        reached: () =>
          expect.poll(() => worker.evaluate("self.isHeld")).toBe(true),
        release: () => worker.evaluate("self.held.resolve()"),
      };
    },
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
    /** Changes the shortcut, or removes it without keys, as a user can in Chrome's own settings. */
    setShortcut: async (keys: string) => {
      const settings = await context.newPage();
      await settings.goto("chrome://extensions");
      await settings.evaluate(
        `chrome.developerPrivate.updateExtensionCommand({ commandName: "run-first-action", extensionId: "${extensionId}", keybinding: "${keys}" })`
      );
      await settings.close();
    },
    settingsUrl,
    /** Waits until Pogo has told the open tabs about the switch, which a held one hears later. */
    expectTabsTold: (on: boolean) =>
      expect
        .poll(() =>
          worker.evaluate(
            `navigator.locks.request("ask", async () => (await chrome.scripting.getRegisteredContentScripts()).length)`
          )
        )
        .toBe(on ? 1 : 0),
    /** Puts the background script to sleep, as Chrome does after half a minute. */
    stopWorker: async () => {
      const { targetInfos } = await browser.send("Target.getTargets");
      await browser.send("Target.closeTarget", {
        targetId:
          targetInfos.find(({ type }) => type === "service_worker")?.targetId ??
          "",
      });
    },
    /** Shows a page at an address, as GitHub would. */
    show: async (address: string, html: string) => {
      await context.route(
        ({ href }) => href === address.split("#", 1)[0],
        (route) =>
          // GitHub has data at the same address, for a page that asks.
          route.request().headers().accept === "application/json"
            ? route.fallback()
            : route.fulfill({
                body: html,
                contentType: "text/html; charset=utf-8",
              })
      );
      await tab.goto("about:blank");
      await tab.goto(address);
    },
    /** Flips the switch in the settings, in a tab of its own. */
    switchAccess: async (on: boolean) => {
      if (on) {
        await allowGitHub();
      }
      const settings = await context.newPage();
      await settings.goto(settingsUrl);
      const toggle = settings.getByRole("switch", {
        name: "Ask agent and review count",
      });
      // A profile that is used again has it on already.
      if ((await toggle.isChecked()) !== on) {
        await toggle.click();
      }
      await expect(toggle).toBeChecked({ checked: on });
      await settings.close();
    },
    tab,
    welcome,
    /** Loads Pogo again, which Chrome treats as an update. */
    update: () =>
      browser.send("Extensions.loadUnpacked", { path: resolve(EXTENSION) }),
    worker,
  };
};
