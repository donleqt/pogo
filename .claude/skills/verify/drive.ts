import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import type { CDPSession, Page } from "@playwright/test";
import { chromium } from "@playwright/test";

const EXTENSION = ".output/chrome-mv3";
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    actions: { type: "string" },
    add: { type: "string" },
    click: { type: "string" },
    drag: { type: "string" },
    edit: { type: "string" },
    headed: { type: "boolean" },
    out: { default: ".output/verify", type: "string" },
    remove: { type: "string" },
    settings: { type: "boolean" },
    shortcut: { type: "boolean" },
    up: { type: "string" },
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
    // The default screen shrinks at this scale and cuts off a popup with four actions.
    "--screen-info={2880x1800 devicePixelRatio=2}",
    // `context.route` misses tabs the extension opens, so every host but GitHub's points at a closed local port.
    "--host-resolver-rules=MAP * 127.0.0.1:9, EXCLUDE github.com, EXCLUDE *.githubassets.com, EXCLUDE *.githubusercontent.com",
  ],
  channel: "chromium",
  deviceScaleFactor: 2,
  headless: !values.headed,
});

const listPages = async (browser: CDPSession) =>
  (await browser.send("Target.getTargets")).targetInfos.filter(
    ({ type }) => type === "page"
  );

/** Clicks Pogo in the toolbar, prints what the popup says and captures it. */
const openPopup = async (browser: CDPSession, extensionId: string) => {
  const { targetInfos: tabs } = await browser.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  await browser.send("Extensions.triggerAction", {
    id: extensionId,
    targetId: tabs[0]?.targetId ?? "",
  });
  const target = await poll(async () =>
    (await listPages(browser)).find(({ url }) => url.endsWith("/popup.html"))
  );
  if (!target) {
    throw new Error("The popup did not open");
  }
  const { sessionId } = await browser.send("Target.attachToTarget", {
    flatten: false,
    targetId: target.targetId,
  });
  const send = async (method: string, params: object = {}) => {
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
  const evaluate = async (expression: string) =>
    (await send("Runtime.evaluate", { expression })).result.value;

  console.log(
    "popup:",
    JSON.stringify(await poll(() => evaluate("document.body.innerText")))
  );
  for (const scheme of ["light", "dark"]) {
    // biome-ignore lint/performance/noAwaitInLoops: one popup, one scheme at a time
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: scheme }],
    });
    // The buttons fade to the new colours.
    await sleep(400);
    const { data } = await send("Page.captureScreenshot");
    writeFileSync(
      join(values.out, `popup-${scheme}.png`),
      Buffer.from(data, "base64")
    );
  }

  return {
    click: async (name: string) => {
      if (
        !(await evaluate(
          `(() => { const control = [...document.querySelectorAll("a, button")].find(({ ariaLabel, innerText }) => (ariaLabel ?? innerText) === ${JSON.stringify(name)}); setTimeout(() => control?.click()); return Boolean(control); })()`
        ))
      ) {
        throw new Error(`The popup has no "${name}" button`);
      }
    },
    close: async () => {
      // A visible browser has already closed it when a tab opened.
      await browser
        .send("Target.closeTarget", { targetId: target.targetId })
        .catch(() => null);
      await poll(async () =>
        (await listPages(browser)).every(
          ({ targetId }) => targetId !== target.targetId
        )
      );
    },
  };
};

/** Splits `<name>=<rest>` at the first equals sign. */
const splitPair = (pair: string) => {
  const [name = ""] = pair.split("=", 1);
  return [name, pair.slice(name.length + 1)] as const;
};

/** Makes the changes the options ask for on the settings screen, then prints the list and captures it. */
const changeSettings = async (settings: Page) => {
  const button = (name: string) =>
    settings.getByRole("button", { exact: true, name });
  const capture = async (name: string) => {
    // Dialogs and rows take a moment to stop moving.
    await sleep(400);
    await settings.screenshot({ path: join(values.out, `${name}.png`) });
  };
  const save = async (name: string, label: string, message: string) => {
    await settings.getByLabel("Name").fill(label);
    await settings.getByLabel("Message").fill(message);
    await capture(name);
    await button("Save").click();
    await settings.getByRole("dialog").waitFor({ state: "detached" });
  };

  await button("Add action").waitFor();
  if (values.add) {
    await button("Add action").click();
    await save("add", ...splitPair(values.add));
  }
  if (values.edit) {
    const [label, message] = splitPair(values.edit);
    await button(`Edit ${label}`).click();
    await save("edit", label, message);
  }
  if (values.drag) {
    const [label, target] = splitPair(values.drag);
    await button(`Reorder ${label}`).hover();
    await settings.mouse.down();
    const place = await button(`Reorder ${target}`).boundingBox();
    if (!place) {
      throw new Error(`"${target}" is not in the list`);
    }
    // One jump only picks the row up. It follows the moves after that.
    await settings.mouse.move(
      place.x + place.width / 2,
      place.y + place.height / 2,
      { steps: 10 }
    );
    await capture("drag");
    await settings.mouse.up();
    await sleep(400);
  }
  if (values.up) {
    await button(`Reorder ${values.up}`).focus();
    for (const key of ["Space", "ArrowUp", "Space"]) {
      // biome-ignore lint/performance/noAwaitInLoops: a key pressed while the row still moves is ignored
      await settings.keyboard.press(key);
      await sleep(400);
    }
  }
  if (values.remove) {
    await button(`Remove ${values.remove}`).click();
    await capture("remove");
    await button("Remove").click();
    await settings.getByRole("alertdialog").waitFor({ state: "detached" });
  }

  await settings.emulateMedia({ colorScheme: "dark" });
  await capture("settings-dark");
  await settings.emulateMedia({ colorScheme: "light" });
  await capture("settings-light");
  console.log("settings:", await settings.getByRole("group").allInnerTexts());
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

  const extensionId = new URL(worker.url()).host;
  if (
    [
      values.settings,
      values.add,
      values.edit,
      values.drag,
      values.up,
      values.remove,
    ].some(Boolean)
  ) {
    const popup = await openPopup(browser, extensionId);
    const opened = context.waitForEvent("page");
    await popup.click("Settings");
    const settings = await opened;
    await changeSettings(settings);
    await settings.close();
    await popup.close();
    await tab.bringToFront();
  }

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
    const popup = await openPopup(browser, extensionId);
    if (values.click) {
      await popup.click(values.click);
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
