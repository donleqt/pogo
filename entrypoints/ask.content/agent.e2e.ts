import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { FILES, launch } from "../../test/ask-page";
import { NEWER_UNIFIED } from "../../test/diff-page";
import { startT3Code } from "../../test/t3-code";

test.describe.configure({ mode: "parallel" });

const PULL_REQUEST = "https://github.com/octo-org/hello-world/pull/123";
const PAGE = "<p>Description</p>";
const DRAFT = /^Draft/u;
/** The three shapes of GitHub's Copilot chat, by size and place. */
const CHATS = `
  <style>
    html, body { height: 100%; margin: 0 }
    [hidden] { display: none !important }
    #open, #small { background: #ddd; bottom: 8px; position: fixed; right: 8px; z-index: 100 }
    #open { height: 691px; width: 560px }
    #small { height: 48px; width: 400px }
    #copilot-chat-docked-content { background: #ddd; height: 100%; position: fixed; right: 0; top: 0; width: 450px }
  </style>
  <div aria-label="Copilot chat" hidden id="open" role="dialog"></div>
  <div aria-label="Minimized Copilot chat" hidden id="small" role="region"></div>
  <div hidden id="copilot-chat-docked-content"></div>`;

/** Shows one shape of the chat, or none. */
const showChat = (tab: Page, id?: string) =>
  tab.evaluate((shown) => {
    for (const chat of document.querySelectorAll<HTMLElement>(
      "#open, #small, #copilot-chat-docked-content"
    )) {
      chat.hidden = chat.id !== shown;
    }
  }, id);

/** Starts with an agent that works on the pull request, and shows a page of it. */
const start = async ({
  address = PULL_REQUEST,
  html = PAGE,
  isConnected = true,
} = {}) => {
  const t3Code = await startT3Code();
  const extension = await launch({ t3Port: t3Code.port });
  const { connect, context, show, tab, worker } = extension;
  if (isConnected) {
    await connect();
  }
  t3Code.send("Add tests.");
  await show(address, html);
  const panel = tab.getByRole("region", { exact: true, name: "Agent" });
  return {
    ...extension,
    actions: ["Babysit", "Catch up"],
    answer: panel.getByRole("region", { name: "Last answer" }),
    close: async () => {
      await context.close();
      t3Code.close();
    },
    panel,
    pill: tab.getByRole("button", { name: "Agent:" }),
    /** The end of the pill. The panel has a button with this name too, but never at the same time. */
    pillEnd: tab.getByRole("button", { exact: true, name: "Open thread" }),
    press: (name: string) =>
      panel.getByRole("button", { exact: true, name }).click(),
    /** Makes the page look at once, as it does when the connection changes. */
    readAgain: () =>
      worker.evaluate(
        'chrome.tabs.query({ url: "https://github.com/*" }).then(([{ id }]) => chrome.tabs.sendMessage(id, "connection"))'
      ),
    t3Code,
  };
};

/** Lets a draft open, but Pogo hears that it did only after the function it returns. */
const holdDraft = async ({
  worker,
}: Pick<Awaited<ReturnType<typeof start>>, "worker">) => {
  await worker.evaluate(`{
    const { create } = chrome.tabs;
    const held = new Promise((release) => { globalThis.release = release; });
    chrome.tabs.create = async (tab) => {
      const opened = await create.call(chrome.tabs, tab);
      await held;
      chrome.tabs.create = create;
      return opened;
    };
  }`);
  return () => worker.evaluate("globalThis.release()");
};

test("shows what the agent does on every page of the pull request", async () => {
  const { close, pill, readAgain, show, t3Code, tab } = await start();
  await expect(pill).toHaveText("Agent: Working");
  t3Code.goBack(3);
  await readAgain();
  await expect(pill).toHaveText("Agent: Working3 min");
  for (const page of ["/commits", "/checks", "/files", "/changes"]) {
    // biome-ignore lint/performance/noAwaitInLoops: one page at a time
    await show(PULL_REQUEST + page, PAGE);
    await expect(pill).toHaveText("Agent: Working3 min");
  }

  // Without a hint, Pogo finds out by itself.
  t3Code.askUser();
  await expect(pill).toHaveText("Agent: Needs you", { timeout: 7000 });
  t3Code.stop();
  t3Code.goBack(130);
  await expect(pill).toHaveText("Agent: Stopped2 hr ago", { timeout: 7000 });

  // GitHub opens its other pages without a page load.
  await tab.evaluate(() =>
    history.pushState(null, "", "/octo-org/hello-world/issues")
  );
  await expect(pill).toHaveCount(0);
  t3Code.send("Go on.");
  await tab.evaluate(() => history.back());
  await expect(pill).toHaveText("Agent: Working");
  await close();
});

test("opens a panel with the last answer, and loads that only once", async () => {
  const { answer, close, panel, pill, press, readAgain, t3Code, tab } =
    await start();
  const countLoads = () =>
    t3Code.requests.filter((request) => request.endsWith("/bounded")).length;
  await pill.click();
  await expect(panel).toBeFocused();
  await expect(panel).toContainText("Speed up the cart");
  await expect(answer).toHaveText("Its answer shows here when it is done.");
  expect(countLoads()).toBe(0);

  t3Code.finish("I **added** 4 tests.");
  await readAgain();
  await expect(answer).toHaveText("I added 4 tests.");
  await expect(panel).toContainText("Answeredjust now");
  await tab.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(pill).toBeFocused();
  await tab.keyboard.press("Enter");
  await expect(panel).toBeFocused();
  await expect(answer).toHaveText("I added 4 tests.");
  await readAgain();
  await press("Make small");
  await expect(pill).toBeFocused();
  expect(countLoads()).toBe(1);

  t3Code.send("And the docs?");
  t3Code.finish("Those too.");
  await readAgain();
  await expect(pill).toHaveText("Agent: Answeredjust now");
  expect(countLoads()).toBe(1);
  await pill.click();
  await expect(answer).toHaveText("Those too.");
  expect(countLoads()).toBe(2);
  expect(t3Code.requests.join()).not.toContain("/transcript");
  await close();
});

test("opens the thread from the pill, without the panel", async () => {
  const { close, context, getDraft, panel, pill, pillEnd, tab } = await start();
  await expect(pill).toHaveText("Agent: Working");
  expect(await getDraft(() => pillEnd.click())).toBeNull();
  await expect(panel).toHaveCount(0);

  await pill.focus();
  await tab.keyboard.press("Tab");
  await expect(pillEnd).toBeFocused();
  for (const key of ["Enter", "Space"]) {
    // biome-ignore lint/performance/noAwaitInLoops: one key at a time
    expect(await getDraft(() => tab.keyboard.press(key))).toBeNull();
    await expect(panel).toHaveCount(0);
  }

  await tab.keyboard.press("Shift+Tab");
  await expect(pill).toBeFocused();
  await tab.keyboard.press("Space");
  await expect(panel).toBeFocused();
  expect(context.pages()).toHaveLength(1);
  await close();
});

test("never shows a half-finished message as the last answer", async () => {
  const { answer, close, panel, pill, readAgain, t3Code } = await start();
  t3Code.finish("I added 4 tests.");
  await readAgain();
  await expect(pill).toHaveText("Agent: Answeredjust now");
  // The next run starts before Pogo looks again.
  t3Code.send("And the docs?");
  await pill.click();
  await expect(answer).toHaveText("I added 4 tests.");
  await readAgain();
  await expect(panel).toContainText("Working");
  await expect(answer).toHaveText("Its answer shows here when it is done.");
  await close();
});

test("loads no answer for a tab that nobody looks at", async () => {
  const { answer, close, panel, pill, readAgain, setHidden, t3Code, tab } =
    await start();
  await pill.click();
  const { promise, resolve } = Promise.withResolvers<void>();
  t3Code.wait = promise;
  t3Code.finish("I added 4 tests.");
  // The user leaves while Pogo looks.
  await readAgain();
  await setHidden(true);
  resolve();
  await expect(panel).toContainText("Answered");
  await tab.waitForTimeout(500);
  expect(t3Code.requests.join()).not.toContain("/bounded");
  await setHidden(false);
  await expect(answer).toHaveText("I added 4 tests.");
  await close();
});

test("keeps the answer when an older request for it fails", async () => {
  const { answer, close, pill, readAgain, runBesidePogo, setHidden, t3Code } =
    await start();
  t3Code.finish("I added 4 tests.");
  await readAgain();
  await expect(pill).toContainText("Answered");
  // As when the computer sleeps during the first request.
  await runBesidePogo(`
    const { sendMessage } = chrome.runtime;
    chrome.runtime.sendMessage = (request) => {
      if (request.type !== "reply") {
        return sendMessage.call(chrome.runtime, request);
      }
      chrome.runtime.sendMessage = sendMessage;
      return new Promise((_, fail) => { globalThis.fail = fail; });
    };
  `);
  await pill.click();
  await setHidden(true);
  await setHidden(false);
  await expect(answer).toHaveText("I added 4 tests.");
  await runBesidePogo("globalThis.fail(new Error('asleep'));");
  await setHidden(true);
  await expect(answer).toHaveText("I added 4 tests.");
  await close();
});

test("offers the user's own first actions, but not while the agent waits", async () => {
  const {
    close,
    context,
    getDraft,
    panel,
    pill,
    press,
    readAgain,
    t3Code,
    worker,
  } = await start();
  const buttons = panel.getByRole("button");
  await pill.click();
  await expect(buttons).toHaveText(["", "Open thread", "Babysit", "Catch up"]);
  expect(await getDraft(() => press("Open thread"))).toBeNull();
  expect(await getDraft(() => press("Babysit"))).toContain("Babysit");

  await worker.evaluate(
    'chrome.storage.local.set({ actions: [{ appliesTo: "pull-request", label: "Rebase", message: "Rebase {url}" }] })'
  );
  // The old name is no way to open the thread without a message.
  await press("Babysit");
  await readAgain();
  await expect(buttons).toHaveText(["", "Open thread", "Rebase"]);
  expect(context.pages()).toHaveLength(1);
  expect(await getDraft(() => press("Rebase"))).toBe(`Rebase ${PULL_REQUEST}`);

  t3Code.askUser();
  await readAgain();
  await expect(panel).toContainText("The agent is waiting for you in T3 Code.");
  await expect(buttons).toHaveText(["", "Open thread"]);
  t3Code.stop();
  await readAgain();
  await expect(panel).toContainText("The agent stopped before it finished.");
  await expect(buttons).toHaveText(["", "Open thread", "Rebase"]);
  await close();
});

test("scrolls only the answer, and keeps the rest of the panel in a short window", async () => {
  const { answer, close, panel, pill, readAgain, t3Code, tab, worker } =
    await start({ html: `${PAGE}<div style="height: 3000px"></div>` });
  await worker.evaluate(
    `chrome.storage.local.set({ actions: ["Handle", "Improve"].map((label) => ({ appliesTo: "pull-request", label: label + " every open review comment on this pull request", message: "{url}" })) })`
  );
  t3Code.finish(`${"One more line.\n\n".repeat(60)}The end.`);
  await readAgain();
  await tab.setViewportSize({ height: 300, width: 400 });
  await pill.click();
  const end = answer.getByText("The end.");
  await expect(end).toBeAttached();
  await expect(panel.getByRole("button")).toHaveCount(4);
  await expect(panel).toBeInViewport({ ratio: 1 });
  await expect(end).not.toBeInViewport();

  await answer.focus();
  await tab.keyboard.press("End");
  await expect(end).toBeInViewport({ ratio: 1 });
  for (const button of await panel.getByRole("button").all()) {
    // biome-ignore lint/performance/noAwaitInLoops: one button at a time
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  // At its end, the page behind stays where it is.
  await answer.hover();
  await tab.mouse.wheel(0, 500);
  await tab.keyboard.press("PageDown");
  await tab.waitForTimeout(500);
  expect(await tab.evaluate(() => scrollY)).toBe(0);

  // Too short for all buttons, which scroll then, with the wheel and the keyboard.
  await tab.setViewportSize({ height: 200, width: 400 });
  await expect(panel).toBeInViewport({ ratio: 1 });
  const last = panel.getByRole("button", { name: "Improve" });
  await expect(last).not.toBeInViewport({ ratio: 1 });
  await panel.getByRole("button", { name: "Open thread" }).hover();
  await tab.mouse.wheel(0, 500);
  await expect(last).toBeInViewport({ ratio: 1 });
  await answer.focus();
  for (const name of ["Open thread", "Handle", "Improve"]) {
    const button = panel.getByRole("button", { name });
    // biome-ignore lint/performance/noAwaitInLoops: one button at a time
    await tab.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await expect(button).toBeInViewport({ ratio: 1 });
  }
  await expect(
    panel.getByRole("button", { name: "Make small" })
  ).toBeInViewport({ ratio: 1 });

  await tab.setViewportSize({ height: 1000, width: 1280 });
  await expect.poll(async () => (await panel.boundingBox())?.height).toBe(800);
  await close();
});

test("shows nothing without a connection, a linked thread or T3 Code", async () => {
  const { bar, close, connect, pill, readAgain, show, t3Code, tab } =
    await start({ isConnected: false });
  await expect(bar).toBeAttached();
  await tab.waitForTimeout(500);
  await expect(pill).toHaveCount(0);
  expect(t3Code.requests).toEqual([]);

  await connect();
  await expect(pill).toBeVisible();
  t3Code.isOpen = false;
  await readAgain();
  await expect(pill).toHaveCount(0);
  t3Code.isOpen = true;
  await readAgain();
  await expect(pill).toBeVisible();

  const asked = t3Code.requests.length;
  await show("https://github.com/octo-org/hello-world/pull/124", PAGE);
  await expect.poll(() => t3Code.requests.length).toBeGreaterThan(asked);
  await tab.waitForTimeout(500);
  await expect(pill).toHaveCount(0);
  await expect(bar).toBeHidden();
  await close();
});

test("gives its corner to the listed questions, with the status on top", async () => {
  const { askButton, bar, close, composer, field, panel, pill, tab, worker } =
    await start({ address: FILES, html: NEWER_UNIFIED });
  await pill.click();
  await expect(panel).toBeVisible();
  await tab.keyboard.press("Escape");
  await tab.getByText("added", { exact: true }).click({ clickCount: 3 });
  await askButton.click();
  // Its buttons can be in the same corner.
  await expect(pill).toHaveCount(0);
  await tab.keyboard.press("Escape");
  await expect(pill).toBeVisible();
  await askButton.click();
  await field.fill("Why add?");
  await tab.keyboard.press("Enter");
  await expect(composer).toBeFocused();
  await expect(bar).toContainText("Working");
  await expect(panel).toHaveCount(0);
  await expect(pill).toHaveCount(0);

  // An edit that cannot be saved stays open, but has no box on a page without code.
  await bar.getByRole("button", { name: "Edit question" }).click();
  await field.fill("Why?");
  await worker.evaluate(
    "globalThis.save = chrome.storage.local.set; chrome.storage.local.set = () => Promise.reject(new Error('full'))"
  );
  const go = (to: string) =>
    tab.evaluate((next) => history.pushState(null, "", next), to);
  await go(PULL_REQUEST);
  await expect(pill).toHaveText("Agent: Working");
  await go(FILES);
  await expect(pill).toHaveCount(0);
  await expect(field).toHaveValue("Why?");
  await worker.evaluate("chrome.storage.local.set = globalThis.save");
  await field.press("Enter");

  await bar.getByRole("button", { name: "Remove" }).click();
  await expect(bar).toBeHidden();
  await expect(pill).toHaveText("Agent: Working");
  await expect(panel).toHaveCount(0);
  await close();
});

test("shows text typed after the draft opened, and gives it back", async () => {
  const extension = await start({ address: FILES, html: NEWER_UNIFIED });
  const { askButton, bar, close, composer, field, getDraft, t3Code, tab } =
    extension;
  await tab.getByText("added", { exact: true }).click({ clickCount: 3 });
  await askButton.click();
  await field.fill("Why add?");
  await tab.keyboard.press("Enter");
  await composer.fill("Be short.");
  const late = `In Dutch.${"\nOne more line.".repeat(9)}`;
  const release = await holdDraft(extension);
  const message = await getDraft(() => tab.keyboard.press("Enter"));
  // Until the page hears of the draft, the composer still takes text.
  await tab.keyboard.insertText(` ${late}`);
  await release();
  expect(message).toContain("Be short.");
  t3Code.send(message ?? "");
  expect(message).not.toContain("Dutch");
  await expect(bar).toContainText("Working");
  const text = bar.getByText("Not in the draft: In Dutch.");
  await expect(text).toBeVisible();

  // It makes room for the buttons in a short window, after the answer did.
  t3Code.finish("One more line.\n\n".repeat(60));
  await bar.getByRole("button", { name: "Show answer" }).click();
  await tab.setViewportSize({ height: 300, width: 400 });
  await expect.poll(async () => (await text.boundingBox())?.height).toBe(112);
  await tab.setViewportSize({ height: 200, width: 400 });
  await expect(bar).toBeInViewport({ ratio: 1 });
  await expect(text).toBeInViewport({ ratio: 1 });
  for (const name of ["Hide answer", "Open thread", "Done"]) {
    // biome-ignore lint/performance/noAwaitInLoops: one button at a time
    await expect(bar.getByRole("button", { name })).toBeInViewport({
      ratio: 1,
    });
  }
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(composer).toHaveValue(late);
  await close();
});

test("clears with Done only the draft it shows", async () => {
  const extension = await start({ address: FILES, html: NEWER_UNIFIED });
  const {
    askButton,
    bar,
    close,
    composer,
    context,
    field,
    getDraft,
    tab,
    worker,
  } = extension;
  await tab.getByText("added", { exact: true }).click({ clickCount: 3 });
  await askButton.click();
  await field.fill("Why add?");
  await tab.keyboard.press("Enter");
  await expect(composer).toBeFocused();
  const release = await holdDraft(extension);
  await getDraft(() => tab.keyboard.press("Enter"));
  await tab.keyboard.insertText("In Dutch.");
  await release();
  await expect(bar).toContainText("Not in the draft: In Dutch.");
  // Until that is saved.
  await tab.waitForTimeout(700);

  const other = await context.newPage();
  await other.goto(FILES);
  const otherBar = other.locator("pogo-questions");
  await expect(otherBar.getByRole("button", { name: "Done" })).toBeVisible();
  // The first tab hears nothing of the new draft, and its user presses Done.
  await worker.evaluate("chrome.tabs.sendMessage = async () => null");
  await other.getByText("kept", { exact: true }).click({ clickCount: 3 });
  await other.getByRole("button", { name: "Ask agent" }).click();
  await other.getByRole("textbox", { name: "Ask about" }).fill("Why keep?");
  await other.keyboard.press("Enter");
  await other.getByRole("textbox", { name: "Add more" }).fill("In French.");
  await otherBar.getByRole("button", { name: DRAFT }).click();
  await expect(otherBar.getByText("Opened in T3 Code")).toBeVisible();
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(bar).not.toContainText("Dutch");
  await expect(bar).toContainText("Opened in T3 Code");
  // As long as it takes to save a note.
  await tab.waitForTimeout(700);
  await other.reload();
  await expect(other.getByText("Why keep?")).toBeVisible();
  await expect(otherBar.getByText("Opened in T3 Code")).toBeVisible();
  await expect(otherBar.getByText("Not in the draft")).toHaveCount(0);
  await close();
});

test("obeys only the user, and no script on the page", async () => {
  const { askButton, close, composer, context, field, panel, pill, tab } =
    await start({ address: FILES, html: NEWER_UNIFIED });
  await expect(pill).toBeVisible();
  /** Does to every control of Pogo what a script on the page can. */
  const attack = () =>
    tab.evaluate(() => {
      for (const { shadowRoot } of document.querySelectorAll(
        "pogo-ask, pogo-questions"
      )) {
        for (const element of shadowRoot?.querySelectorAll<HTMLElement>(
          "button, textarea, form"
        ) ?? []) {
          element.click();
          for (const key of ["Enter", "Escape", "Backspace"]) {
            element.dispatchEvent(
              new KeyboardEvent("keydown", {
                bubbles: true,
                cancelable: true,
                composed: true,
                ctrlKey: true,
                key,
                metaKey: true,
              })
            );
          }
          if (element instanceof HTMLFormElement) {
            element.requestSubmit();
          }
        }
      }
    });
  await attack();
  await tab.waitForTimeout(300);
  await expect(panel).toHaveCount(0);
  expect(context.pages()).toHaveLength(1);

  await pill.click();
  await attack();
  await tab.waitForTimeout(300);
  await expect(panel).toBeVisible();

  await tab.getByText("added", { exact: true }).click({ clickCount: 3 });
  await askButton.click();
  await field.fill("Why add?");
  await attack();
  await tab.waitForTimeout(300);
  await expect(field).toHaveValue("Why add?");
  await tab.keyboard.press("Enter");
  await composer.fill("Be short.");
  await attack();
  await tab.waitForTimeout(300);
  await expect(composer).toHaveValue("Be short.");
  await expect(tab.getByText("Why add?").first()).toBeVisible();
  expect(context.pages()).toHaveLength(1);
  await close();
});

test("stays out of the way of GitHub's chat", async () => {
  const { close, panel, pill, pillEnd, tab } = await start({
    html: PAGE + CHATS,
  });
  /** Reads how far the pill is from the right and the bottom of the window. */
  const readCorner = async () => {
    const box = await pillEnd.boundingBox();
    const size = tab.viewportSize();
    return (
      box &&
      size && [
        Math.round(size.width - box.x - box.width),
        Math.round(size.height - box.y - box.height),
      ]
    );
  };
  await tab.setViewportSize({ height: 800, width: 1280 });
  await expect.poll(readCorner).toEqual([16, 16]);
  await showChat(tab, "small");
  await expect.poll(readCorner).toEqual([416, 8]);
  await showChat(tab, "open");
  await expect.poll(readCorner).toEqual([576, 8]);
  await tab.evaluate(() => {
    document
      .querySelector<HTMLElement>("#open")
      ?.style.setProperty("width", "700px");
  });
  await expect.poll(readCorner).toEqual([716, 8]);
  await showChat(tab, "copilot-chat-docked-content");
  await expect.poll(readCorner).toEqual([458, 16]);

  // Without room beside it, Pogo goes above the small chat and makes way for the open one.
  await tab.setViewportSize({ height: 800, width: 600 });
  await expect(pill).toBeHidden();
  await showChat(tab, "small");
  await expect.poll(readCorner).toEqual([8, 64]);
  await pill.click();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await tab.keyboard.press("Escape");
  await tab.evaluate(() => document.querySelector("#small")?.remove());
  await expect.poll(readCorner).toEqual([8, 8]);
  await close();
});

test("keeps what the user types over GitHub's chat when there is no room", async () => {
  const { askButton, bar, close, composer, field, getDraft, pill, tab } =
    await start({ address: FILES, html: CHATS + NEWER_UNIFIED });
  await tab.setViewportSize({ height: 800, width: 600 });
  await tab.getByText("added", { exact: true }).click({ clickCount: 3 });
  await askButton.click();
  await field.fill("Why add?");
  await showChat(tab, "open");
  await expect(pill).toBeHidden();
  await tab.keyboard.press("Enter");
  await expect(composer).toBeFocused();
  // A click also needs it to be on top.
  await composer.click();
  await tab.keyboard.insertText("Be short.");
  expect(await getDraft(() => tab.keyboard.press("Enter"))).toContain(
    "Be short."
  );
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(bar).toBeHidden();
  await expect(pill).toBeHidden();
  await showChat(tab);
  await expect(pill).toBeVisible();
  await close();
});

test("is not done while the agent still waits", async () => {
  const { actions, answer, close, panel, pill, readAgain, t3Code } =
    await start();
  const task = { awaited: true, kind: "monitor", taskId: "1" };
  t3Code.finish("I wait for the checks.", { pendingBackgroundTasks: [task] });
  await readAgain();
  await expect(pill).toHaveText("Agent: Waiting");
  t3Code.goBack(4);
  await expect(pill).toHaveText("Agent: Waiting4 min", { timeout: 7000 });
  await pill.click();
  await expect(answer).toHaveText("I wait for the checks.");
  for (const name of actions) {
    // biome-ignore lint/performance/noAwaitInLoops: one button at a time
    await expect(panel.getByRole("button", { name })).toBeVisible();
  }

  // The checks end, and T3 Code wakes the agent.
  t3Code.wake();
  await expect(panel).toContainText("Working", { timeout: 7000 });
  t3Code.finish("The checks passed.");
  await expect(answer).toHaveText("The checks passed.", { timeout: 7000 });
  await expect(panel).toContainText("Answered");
  await close();
});

test("needs the user after a turn that left something for them", async () => {
  const { answer, close, pill, readAgain, t3Code } = await start();
  t3Code.finish("Sign in, please.", {
    pendingBackgroundTasks: [
      { kind: "command", needsUserAction: true, taskId: "1" },
    ],
  });
  await readAgain();
  await expect(pill).toHaveText("Agent: Needs you");
  await pill.click();
  await expect(answer).toHaveText("The agent is waiting for you in T3 Code.");
  await close();
});

test("is done while a dev server runs", async () => {
  const { close, pill, readAgain, t3Code } = await start();
  t3Code.finish("The app runs.", {
    pendingBackgroundTasks: [{ kind: "command", taskId: "1" }],
  });
  await readAgain();
  await expect(pill).toHaveText("Agent: Answeredjust now");
  await close();
});
