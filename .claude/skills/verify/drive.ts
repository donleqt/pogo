import { createHash } from "node:crypto";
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
    also: { multiple: true, type: "string" },
    as: { type: "string" },
    ask: { type: "string" },
    click: { type: "string" },
    done: { type: "boolean" },
    drag: { type: "string" },
    edit: { type: "string" },
    headed: { type: "boolean" },
    lines: { type: "string" },
    numbers: { type: "string" },
    on: { type: "boolean" },
    out: { default: ".output/verify", type: "string" },
    remove: { type: "string" },
    settings: { type: "boolean" },
    shortcut: { type: "boolean" },
    text: { type: "string" },
    up: { type: "string" },
  },
});
const HANDLE = /^Reorder /u;
const LINE = /:[LR]\d+$/u;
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

/** Waits for the popup, prints what it says and captures it. */
const readPopup = async (browser: CDPSession) => {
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
  for (const scheme of ["dark", "light"]) {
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

/** Clicks Pogo in the toolbar. */
const openPopup = async (browser: CDPSession, extensionId: string) => {
  const { targetInfos: tabs } = await browser.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  await browser.send("Extensions.triggerAction", {
    id: extensionId,
    targetId: tabs[0]?.targetId ?? "",
  });
  return readPopup(browser);
};

/** Splits `<name>=<rest>` at the first equals sign. */
const splitPair = (pair: string) => {
  const [name = ""] = pair.split("=", 1);
  return [name, pair.slice(name.length + 1)] as const;
};

/** Finds both ends of `<path>:R1..R3`, or of `<path>:R1..<other path>:R2`. */
const findLines = (tab: Page, lines: string) => {
  const [from = "", to = from] = lines.split("..");
  const getAnchor = (end: string) =>
    `diff-${createHash("sha256")
      .update((end.includes(":") ? end : from).replace(LINE, ""))
      .digest("hex")}${end.split(":").at(-1)}`;
  return [from, to].map((end) => {
    const anchor = getAnchor(end);
    // The classic page names a line on its number, the newer one on its code.
    return {
      code: tab.locator(
        `xpath=//td[@id="${anchor}"]/following-sibling::td[contains(@class, "blob-code")][1] | //td[@data-line-anchor="${anchor}"][not(@data-diff-cell="hunk")]`
      ),
      number: tab.locator(
        `xpath=//td[@id="${anchor}"] | //td[@data-line-anchor="${anchor}"][not(@data-diff-cell="hunk")]/preceding-sibling::td[normalize-space()][1]`
      ),
    };
  });
};

/** Selects code by dragging over it. */
const dragOver = async (tab: Page, lines: string) => {
  const [from, to] = findLines(tab, lines);
  await from?.code.hover({ position: { x: 2, y: 4 } });
  await tab.mouse.down();
  const end = await to?.code.boundingBox();
  if (!end) {
    throw new Error("The last line is not on the page");
  }
  await tab.mouse.move(end.x + end.width - 4, end.y + end.height - 4, {
    steps: 10,
  });
  await tab.mouse.up();
};

/** Adds the questions of `--also` to the list on the page. */
const addToList = async (tab: Page) => {
  for (const [lines, question] of (values.also ?? []).map(splitPair)) {
    // biome-ignore lint/performance/noAwaitInLoops: one box at a time
    await dragOver(tab, lines);
    await tab.getByRole("button", { name: "Ask agent" }).click();
    await tab.keyboard.type(question);
    await tab.keyboard.press("Enter");
    // The question is on the list once its box is gone and the composer has the focus.
    await tab.locator("pogo-questions textarea:focus").waitFor();
  }
};

/** Selects what the options ask for on the page. */
const select = async (tab: Page) => {
  if (values.numbers) {
    const [from, to] = findLines(tab, values.numbers);
    await from?.number.click();
    if (values.numbers.includes("..")) {
      await to?.number.click({ modifiers: ["Shift"] });
    }
  }
  if (values.lines) {
    await dragOver(tab, values.lines);
  }
  if (values.text) {
    await tab.getByText(values.text).first().click({ clickCount: 3 });
  }
  if (values.lines || values.text || values.numbers) {
    // GitHub writes the picked lines to the address a moment later.
    await sleep(500);
    console.log(
      "selected:",
      await tab.evaluate(() => String(getSelection()).slice(0, 200)),
      new URL(tab.url()).hash
    );
  }
};

/** Turns the switch on. Access given in Chrome's own settings first keeps its prompt away, which no script can click. */
const turnOn = async (extensionId: string) => {
  const settings = await context.newPage();
  await settings.goto("chrome://extensions");
  await settings.evaluate(
    `chrome.developerPrivate.addHostPermission("${extensionId}", "https://github.com/*")`
  );
  await settings.goto(`chrome-extension://${extensionId}/options.html`);
  const name = "Ask agent and review count";
  await settings.getByRole("switch", { name }).click();
  await settings.getByRole("switch", { checked: true, name }).waitFor();
  await settings.close();
};

/** Types the question in the box on the page, captures it and drafts it. */
const ask = async (tab: Page, question: string) => {
  const capture = async (name: string) => {
    for (const colorScheme of ["dark", "light"] as const) {
      // biome-ignore lint/performance/noAwaitInLoops: one page, one scheme at a time
      await tab.emulateMedia({ colorScheme });
      await sleep(400);
      await tab.screenshot({
        path: join(values.out, `${name}-${colorScheme}.png`),
      });
    }
  };
  if (!values.shortcut) {
    await capture("selected");
    await tab.getByRole("button", { name: "Ask agent" }).click();
  }
  await tab.getByRole("textbox", { name: "Ask about" }).waitFor();
  await tab.keyboard.type(question);
  await capture("asked");
  await tab.keyboard.press("ControlOrMeta+Enter");
  await tab.getByText("Opened in T3 Code").waitFor();
  await tab.bringToFront();
  await capture("opened");
};

/** Makes the changes the options ask for on the settings screen, then prints the list and captures it. */
const changeSettings = async (settings: Page) => {
  const button = (name: string) =>
    settings.getByRole("button", { exact: true, name });
  const capture = async (name: string) => {
    // Dialogs and rows take a moment to stop moving.
    await sleep(400);
    await settings.screenshot({
      fullPage: name.startsWith("settings"),
      path: join(values.out, `${name}.png`),
    });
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
  console.log(
    "settings:",
    await settings
      .getByRole("group")
      .filter({ has: settings.getByRole("button", { name: HANDLE }) })
      .allInnerTexts()
  );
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
  // Each start is a first install, which opens this page over the tab.
  const welcome = await poll(async () =>
    context.pages().find((page) => page.url().endsWith("/welcome.html"))
  );
  await welcome?.close();
  mkdirSync(values.out, { recursive: true });
  const extensionId = new URL(worker.url()).host;
  if (values.on || values.ask || values.also) {
    await turnOn(extensionId);
  }
  await tab.goto(address, { waitUntil: "domcontentloaded" });
  if (values.as) {
    // The newer page replaces its first render, and what was selected in it.
    await sleep(4000);
    await tab.evaluate(
      (shown) => history.replaceState(null, "", shown),
      values.as
    );
  }
  await addToList(tab);
  await select(tab);
  await tab.screenshot({ path: join(values.out, "page.png") });
  console.log("page:", tab.url());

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
  } else if (!values.ask) {
    const popup = await openPopup(browser, extensionId);
    if (values.click) {
      await popup.click(values.click);
    }
  }
  if (values.ask) {
    await ask(tab, values.ask);
  }

  if (values.ask || values.click || values.shortcut) {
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
  if (values.done) {
    await tab.getByRole("button", { name: "Done" }).click();
    await sleep(400);
    await tab.screenshot({ path: join(values.out, "done.png") });
    console.log("done:", tab.url());
  }
} finally {
  await context.close();
}
