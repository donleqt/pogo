import type { CDPSession } from "@playwright/test";
import { chromium, expect, test } from "@playwright/test";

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

test("jumps from a pull request to its thread", async () => {
  const context = await chromium.launchPersistentContext("", {
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      "--enable-unsafe-extension-debugging",
      // The routes below do not cover tabs the extension opens, so every host points at a closed local port.
      "--host-resolver-rules=MAP * 127.0.0.1:9",
    ],
    channel: "chromium",
  });
  await context.route("**/*", (route) => route.fulfill({ body: "" }));

  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const extensionId = new URL(worker.url()).host;
  const [tab] = context.pages();
  const browser = await context.browser()?.newBrowserCDPSession();
  if (!(tab && browser)) {
    throw new Error("The browser did not start");
  }

  await tab.goto("https://github.com/octo-org/hello-world/issues/123");
  const emptyPopup = await openPopup(browser, extensionId);
  await expect
    .poll(() => emptyPopup("document.body.innerText"))
    .toBe("Nothing to do here.");
  await emptyPopup("setTimeout(close)");
  await expect.poll(() => findPopup(browser)).toBeUndefined();

  await tab.goto("https://github.com/octo-org/hello-world/pull/123/files");
  const popup = await openPopup(browser, extensionId);
  await expect
    .poll(() => popup("document.querySelector('button')?.innerText"))
    .toBe("Babysit");

  const opened = context.waitForEvent("page");
  await popup("document.querySelector('button').click()");
  await expect(await opened).toHaveURL(
    "https://app.t3.codes/new?pr=octo-org/hello-world/123&prompt=Babysit%20this%20pull%20request%20until%20it%20is%20ready%20to%20merge%3A%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123"
  );

  await context.close();
});
