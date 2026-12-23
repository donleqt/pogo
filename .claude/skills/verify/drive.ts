import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import type { CDPSession } from "@playwright/test";
import { chromium } from "@playwright/test";

const EXTENSION = ".output/chrome-mv3";
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    actions: { type: "string" },
    click: { type: "string" },
    headed: { type: "boolean" },
    out: { default: ".output/verify", type: "string" },
    shortcut: { type: "boolean" },
  },
});
const [address] = positionals;
if (!address) {
  throw new Error("Pass the address of the page to open");
}

const poll = async <T>(read: () => Promise<T | undefined>) => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each read waits for the browser to change
    const found = await read();
    if (found) {
      return found;
    }
    await sleep(100);
  }
};

const context = await chromium.launchPersistentContext("", {
  args: [
    `--disable-extensions-except=${EXTENSION}`,
    `--load-extension=${EXTENSION}`,
    "--enable-unsafe-extension-debugging",
    "--force-device-scale-factor=2",
    // `context.route` misses tabs the extension opens, so every host but GitHub's points at a closed local port.
    "--host-resolver-rules=MAP * 127.0.0.1:9, EXCLUDE github.com, EXCLUDE *.githubassets.com, EXCLUDE *.githubusercontent.com",
  ],
  channel: "chromium",
  headless: !values.headed,
});

const listPages = async (browser: CDPSession) =>
  (await browser.send("Target.getTargets")).targetInfos.filter(
    ({ type }) => type === "page"
  );

/** Clicks Pogo in the toolbar and returns a way to send DevTools commands to its popup. */
const openPopup = async (browser: CDPSession, extensionId: string) => {
  const { targetInfos: tabs } = await browser.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  await browser.send("Extensions.triggerAction", {
    id: extensionId,
    targetId: tabs[0]?.targetId ?? "",
  });
  const popup = await poll(async () =>
    (await listPages(browser)).find(({ url }) => url.endsWith("/popup.html"))
  );
  if (!popup) {
    throw new Error("The popup did not open");
  }
  const { sessionId } = await browser.send("Target.attachToTarget", {
    flatten: false,
    targetId: popup.targetId,
  });

  return async (method: string, params: object = {}) => {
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
};

try {
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const [tab] = context.pages();
  const browser = await context.browser()?.newBrowserCDPSession();
  if (!(tab && browser)) {
    throw new Error("The browser did not start");
  }
  if (values.actions) {
    await worker.evaluate(
      `chrome.storage.local.set({ actions: ${values.actions} })`
    );
  }
  mkdirSync(values.out, { recursive: true });
  await tab.goto(address);
  await tab.screenshot({ path: join(values.out, "page.png") });
  console.log("page:", tab.url());

  if (values.shortcut) {
    await (await context.newCDPSession(tab)).send("Input.dispatchKeyEvent", {
      code: "KeyP",
      key: "p",
      modifiers: 1,
      // macOS ignores the shortcut without its own code for P.
      nativeVirtualKeyCode: 35,
      type: "rawKeyDown",
      windowsVirtualKeyCode: 80,
    });
  } else {
    const popup = await openPopup(browser, new URL(worker.url()).host);
    const evaluate = async (expression: string) =>
      (await popup("Runtime.evaluate", { expression })).result.value;
    console.log(
      "popup:",
      JSON.stringify(await poll(() => evaluate("document.body.innerText")))
    );
    for (const scheme of ["light", "dark"]) {
      // biome-ignore lint/performance/noAwaitInLoops: one popup, one scheme at a time
      await popup("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-color-scheme", value: scheme }],
      });
      const { data } = await popup("Page.captureScreenshot");
      writeFileSync(
        join(values.out, `popup-${scheme}.png`),
        Buffer.from(data, "base64")
      );
    }
    if (
      values.click &&
      !(await evaluate(
        `(() => { const button = [...document.querySelectorAll("button")].find(({ innerText }) => innerText === ${JSON.stringify(values.click)}); setTimeout(() => button?.click()); return Boolean(button); })()`
      ))
    ) {
      throw new Error(`The popup has no "${values.click}" button`);
    }
  }

  if (values.click || values.shortcut) {
    const opened = await poll(async () =>
      (await listPages(browser)).find(
        ({ url }) => url.startsWith("https:") && url !== tab.url()
      )
    );
    console.log("opened:", opened?.url ?? "nothing");
    if (opened) {
      console.log(Object.fromEntries(new URL(opened.url).searchParams));
    }
  }
} finally {
  await context.close();
}
