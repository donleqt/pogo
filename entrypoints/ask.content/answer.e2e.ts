import { expect, test } from "@playwright/test";
import { FILES, launch } from "../../test/ask-page";
import { NEWER_UNIFIED } from "../../test/diff-page";
import { startT3Code } from "../../test/t3-code";

// Each test waits for Pogo to look again a few times.
test.describe.configure({ mode: "parallel" });

const DRAFT = /^Draft/u;

/** Starts on a page with one drafted question, which nobody sent yet. */
const start = async ({ isConnected = true, tokenLife = 3600 } = {}) => {
  const t3Code = Object.assign(await startT3Code(), { tokenLife });
  const extension = await launch({ t3Port: t3Code.port });
  const { askButton, bar, connect, context, field, getDraft, show, tab } =
    extension;
  if (isConnected) {
    await connect();
  }
  await show(FILES, NEWER_UNIFIED);
  await tab.getByText("added", { exact: true }).click({ clickCount: 3 });
  await askButton.click();
  await field.fill("Why add?");
  const message =
    (await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))) ?? "";
  return {
    ...extension,
    answer: tab.getByRole("region", { name: "Answer" }),
    button: (name: string) => bar.getByRole("button", { exact: true, name }),
    close: async () => {
      await context.close();
      t3Code.close();
    },
    message,
    /** Makes the page look at once, as it does when the connection changes. */
    readAgain: () =>
      extension.worker.evaluate(
        'chrome.tabs.query({ url: "https://github.com/*" }).then(([{ id }]) => chrome.tabs.sendMessage(id, "connection").catch(() => null))'
      ),
    status: bar.getByRole("status"),
    t3Code,
  };
};

test("shows what the agent does, and its answer when the user asks for it", async () => {
  const {
    answer,
    bar,
    button,
    close,
    message,
    readAgain,
    status,
    t3Code,
    tab,
    worker,
  } = await start();
  await expect(status).toHaveText("Opened in T3 Code");
  await expect(bar.getByRole("button")).toHaveText(["", "Open thread", "Done"]);

  t3Code.send(`Keep it short. ${message}`);
  await expect(status).toHaveText("Working");
  await expect(bar.getByRole("button")).toHaveText(["Open thread", "Done"]);
  t3Code.askUser();
  await expect(status).toHaveText("Needs you");

  // Pogo looks at once, and forgets the look it had planned.
  t3Code.finish("1. **Because** of `kept`.");
  await readAgain();
  await expect(status).toHaveText("Answered");
  await expect(answer).toBeHidden();
  await button("Show answer").click();
  await expect(answer).toContainText("Because of kept.");
  await expect(answer.getByRole("listitem")).toHaveCount(1);
  const asked = t3Code.requests.length;
  await tab.waitForTimeout(3500);
  expect(t3Code.requests).toHaveLength(asked);

  // It stays while T3 Code is closed, and nothing of it is kept in the browser.
  t3Code.isOpen = false;
  await readAgain();
  await expect.poll(() => t3Code.requests.length).toBeGreaterThan(asked);
  await tab.waitForTimeout(500);
  const askedAgain = t3Code.requests.length;
  await tab.waitForTimeout(3500);
  expect(t3Code.requests).toHaveLength(askedAgain);
  await expect(answer).toContainText("Because of kept.");
  const stored = await worker.evaluate(
    "Promise.all([chrome.storage.local.get(), chrome.storage.session.get(), chrome.storage.sync.get()]).then(JSON.stringify)"
  );
  expect(stored).toContain("Why add?");
  expect(stored).not.toContain("Because");
  expect(stored).not.toContain("secret-");

  await button("Hide answer").click();
  await expect(answer).toBeHidden();
  await button("Done").click();
  await expect(bar).toBeHidden();
  await close();
});

test("keeps following while a message waits, a token ends or T3 Code is closed", async () => {
  // So short that every look needs a new one.
  const {
    answer,
    bar,
    button,
    close,
    context,
    message,
    settingsUrl,
    status,
    t3Code,
    tab,
  } = await start({ tokenLife: 60 });
  t3Code.send("Something else.");
  const begin = t3Code.queue(message);
  await tab.waitForTimeout(3500);
  await expect(status).toHaveText("Opened in T3 Code");
  begin();
  await expect(status).toHaveText("Working");

  t3Code.isOpen = false;
  await expect(status).toHaveText("Opened in T3 Code");
  await expect(bar.getByRole("button")).toHaveText(["", "Open thread", "Done"]);
  t3Code.isOpen = true;
  t3Code.stop();
  await expect(status).toHaveText("Stopped");
  await expect(bar.getByRole("button")).toHaveText(["Open thread", "Done"]);

  // Sent again, the newest message counts.
  t3Code.send(message);
  t3Code.finish("Second try.");
  await expect(status).toHaveText("Answered");
  await button("Show answer").click();
  await expect(answer).toHaveText("Second try.");

  // The settings find out that T3 Code ended the connection.
  t3Code.endConnections();
  await (await context.newPage()).goto(settingsUrl);
  await expect(status).toHaveText("Opened in T3 Code");
  await expect(bar.getByRole("button")).toHaveText(["", "Open thread", "Done"]);
  await close();
});

for (const end of ["finish", "stop"] as const) {
  test(`goes on to a message that waited for another run to ${end}`, async () => {
    const { answer, button, close, message, status, t3Code, tab } =
      await start();
    t3Code.send(message);
    await expect(status).toHaveText("Working");
    const begin = t3Code.queue(message);
    // Pogo sees the message before its run starts.
    await tab.waitForTimeout(3500);
    t3Code[end]("First.");
    begin();
    await tab.waitForTimeout(3500);
    await expect(status).toHaveText("Working");
    t3Code.finish("Second.");
    await expect(status).toHaveText("Answered");
    await button("Show answer").click();
    await expect(answer).toHaveText("Second.");
    await close();
  });
}

/** Counts how often the whole thread was loaded. */
const countLoads = ({ requests }: Awaited<ReturnType<typeof startT3Code>>) =>
  requests.filter((request) => request.endsWith("/transcript")).length;

test("loads the thread only for an answer that it shows and does not have", async () => {
  const {
    answer,
    button,
    close,
    message,
    readAgain,
    show,
    status,
    t3Code,
    tab,
  } = await start();
  /** Opens another page without a page load, as GitHub does. */
  const open = (path: string) =>
    tab.evaluate(
      (next) => history.pushState(null, "", next),
      `/octo-org/hello-world/pull/123${path}`
    );
  /** Changes the thread and lets Pogo look, which should load nothing. */
  const expectNoLoad = async () => {
    const loads = countLoads(t3Code);
    const asked = t3Code.requests.length;
    t3Code.askUser();
    await readAgain();
    await tab.waitForTimeout(500);
    expect(t3Code.requests.length).toBeGreaterThan(asked);
    expect(countLoads(t3Code)).toBe(loads);
  };
  await open("");
  t3Code.send("Something else.");
  await expectNoLoad();

  await open("/files");
  t3Code.send(message);
  t3Code.finish("First.");
  await expect(status).toHaveText("Answered");
  // One load tells that the user went on, so no later run can add to the answer.
  const loaded = countLoads(t3Code);
  t3Code.send("And the docs?");
  await readAgain();
  await expect.poll(() => countLoads(t3Code)).toBe(loaded + 1);
  await expectNoLoad();
  await open("");
  await expectNoLoad();
  await open("/files");
  await expectNoLoad();
  await expect(status).toHaveText("Answered");
  await button("Show answer").click();
  await expect(answer).toHaveText("First.");

  // A new page hears of the draft during its first look, and asks for the answer right after.
  await show(FILES, NEWER_UNIFIED);
  await expect(status).toHaveText("Answered", { timeout: 2000 });
  await close();
});

test("loads a stopped thread again only for a new run", async () => {
  const { answer, button, close, message, readAgain, status, t3Code, tab } =
    await start();
  t3Code.send(message);
  t3Code.stop();
  await expect(status).toHaveText("Stopped");
  t3Code.send("And the docs?");
  await readAgain();
  await tab.waitForTimeout(500);
  const loads = countLoads(t3Code);
  const asked = t3Code.requests.length;
  // The thread changes with everything the agent does.
  t3Code.askUser();
  await tab.waitForTimeout(3500);
  expect(t3Code.requests.length).toBeGreaterThan(asked);
  expect(countLoads(t3Code)).toBe(loads);

  // The questions can be sent again.
  const begin = t3Code.queue(message);
  await readAgain();
  await tab.waitForTimeout(500);
  t3Code.finish("Those too.");
  await readAgain();
  await tab.waitForTimeout(500);
  await expect(status).toHaveText("Stopped");
  begin();
  await expect(status).toHaveText("Working");
  t3Code.finish("Second.");
  await expect(status).toHaveText("Answered");
  await button("Show answer").click();
  await expect(answer).toHaveText("Second.");
  await close();
});

test("does not follow a draft from before Pogo kept its time", async () => {
  const { close, connect, message, status, t3Code, tab, worker } = await start({
    isConnected: false,
  });
  t3Code.send(message);
  t3Code.finish("Old.");
  await worker.evaluate(`
    Promise.all([chrome.storage.local, chrome.storage.session].map(async (area) =>
      area.set(JSON.parse(JSON.stringify(await area.get(), (key, value) => key === "draftedAt" ? undefined : value)))
    ))
  `);
  await connect();
  await tab.waitForTimeout(1000);
  await expect(status).toHaveText("Opened in T3 Code");
  await close();
});

test("never shows an old answer for new questions", async () => {
  const { bar, button, close, context, message, status, t3Code, tab } =
    await start();
  t3Code.send(message);
  t3Code.finish("Old.");
  await expect(status).toHaveText("Answered");
  await tab.goto("https://github.com/octo-org/hello-world/issues");

  // Another tab asks something new while Chrome keeps this page for the back button.
  const other = await context.newPage();
  await other.goto(FILES);
  const otherBar = other.locator("pogo-questions");
  await otherBar.getByRole("button", { name: "Done" }).click();
  await other.getByText("kept", { exact: true }).click({ clickCount: 3 });
  await other.getByRole("button", { name: "Ask agent" }).click();
  await other.getByRole("textbox", { name: "Ask about" }).fill("Why keep?");
  await other.keyboard.press("Enter");
  await otherBar.getByRole("button", { name: DRAFT }).click();
  await expect(otherBar.getByText("Opened in T3 Code")).toBeVisible();

  await tab.bringToFront();
  // A page that Chrome kept does not load again.
  await tab.goBack({ waitUntil: "commit" });
  await expect(tab.getByText("Why keep?")).toBeVisible();
  await expect(status).toHaveText("Opened in T3 Code");
  await expect(button("Show answer")).toHaveCount(0);
  await expect(bar.getByRole("button")).toHaveText(["", "Open thread", "Done"]);
  await close();
});

test("shows a reply as text that can load nothing and run nothing", async () => {
  const { answer, button, close, context, message, t3Code, tab } =
    await start();
  const loaded: string[] = [];
  context.on("request", (request) => loaded.push(request.url()));
  t3Code.send(message);
  t3Code.finish(
    [
      "![A picture](https://example.com/pixel.png)",
      '<img src="https://example.com/pixel.png" onerror="document.title = 1">',
      '<script>document.title = "1"</script>',
      '<iframe src="https://example.com/frame"></iframe>',
      "[safe](https://example.com/page) [script](javascript:alert(1)) [plain](http://example.com) [data](data:text/html,hi)",
      '<a href="javascript:alert(1)">raw</a>',
      "```html\n<b>code</b>\n```",
    ].join("\n\n")
  );
  await button("Show answer").click();
  await expect(answer).toContainText("A picture");
  await expect(answer).toContainText("<script>");
  await expect(answer).toContainText("<b>code</b>");
  await expect(
    answer.locator("img, script, iframe, style, link, object, b")
  ).toHaveCount(0);
  await expect(answer.getByRole("link", { name: "safe" })).toHaveAttribute(
    "href",
    "https://example.com/page"
  );
  await expect(
    answer.locator(
      '[src], [style], [href]:not([href^="https:"][rel="noreferrer"])'
    )
  ).toHaveCount(0);
  expect(loaded.map((url) => new URL(url).hostname)).not.toContain(
    "example.com"
  );
  expect(await tab.title()).not.toBe("1");
  await close();
});

test("keeps the buttons under a long answer in a short window", async () => {
  const { answer, bar, button, close, message, t3Code, tab } = await start();
  t3Code.send(message);
  t3Code.finish(`${"One more line.\n\n".repeat(60)}The end.`);
  await button("Show answer").click();
  await tab.setViewportSize({ height: 200, width: 400 });
  await expect(bar).toBeInViewport({ ratio: 1 });
  await answer.focus();
  await tab.keyboard.press("End");
  await expect(answer.getByText("The end.")).toBeInViewport({ ratio: 1 });
  await expect(button("Done")).toBeInViewport({ ratio: 1 });
  await close();
});

test("asks T3 Code nothing away from the pull request", async () => {
  const { bar, close, message, status, t3Code, tab } = await start();
  t3Code.send(message);
  t3Code.askUser();
  await expect(status).toHaveText("Needs you");

  // GitHub opens its other pages without a page load.
  await tab.evaluate(() =>
    history.pushState(null, "", "/octo-org/hello-world/issues")
  );
  await expect(bar).toHaveCount(0);
  await tab.waitForTimeout(500);
  const before = t3Code.requests.length;
  // Longer than the longest pause while the agent is busy.
  await tab.waitForTimeout(5500);
  expect(t3Code.requests).toHaveLength(before);
  await tab.evaluate(() =>
    history.pushState(null, "", "/octo-org/hello-world/pull/124")
  );
  await expect.poll(() => t3Code.requests.length).toBeGreaterThan(before);
  await expect(bar).toBeHidden();
  await expect(tab.getByRole("button", { name: "Agent:" })).toHaveCount(0);
  await tab.evaluate(() => history.go(-2));
  await expect(status).toHaveText("Needs you");
  await close();
});

test("asks T3 Code nothing without a connection or someone who looks", async () => {
  const {
    bar,
    close,
    connect,
    message,
    runBesidePogo,
    setHidden,
    settingsUrl,
    context,
    status,
    t3Code,
    tab,
  } = await start({ isConnected: false });
  t3Code.send(message);
  await tab.waitForTimeout(3500);
  await expect(status).toHaveText("Opened in T3 Code");
  expect(t3Code.requests).toEqual([]);

  // An open page follows once Pogo is connected, and stops when it is not.
  await connect();
  await expect(status).toHaveText("Working");

  // Chrome can end the background script while it looks.
  await runBesidePogo(`
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async () => {
      chrome.runtime.sendMessage = send;
      throw new Error("The message port closed.");
    };
  `);
  await expect(status).toHaveText("Opened in T3 Code");
  await expect(status).toHaveText("Working");

  // A script on the page cannot end or change the connection.
  await runBesidePogo(
    'await chrome.runtime.sendMessage({ type: "disconnect" }).catch(() => null)'
  );
  await setHidden(true);
  await tab.waitForTimeout(3500);
  const seen = t3Code.requests.length;
  await tab.waitForTimeout(3500);
  expect(t3Code.requests).toHaveLength(seen);
  t3Code.askUser();
  await setHidden(false);
  await expect(status).toHaveText("Needs you");

  const settings = await context.newPage();
  await settings.goto(settingsUrl);
  await settings.getByRole("button", { name: "Disconnect" }).click();
  await expect(
    settings.getByRole("switch", { name: "Answers from T3 Code" })
  ).toBeFocused();
  await expect(status).toHaveText("Opened in T3 Code");
  const asked = t3Code.requests.length;
  await tab.waitForTimeout(3500);
  expect(t3Code.requests).toHaveLength(asked);
  await expect(bar.getByRole("button")).toHaveText(["", "Open thread", "Done"]);
  await close();
});

test("shows the answer that comes after the agent's wait", async () => {
  const { answer, button, close, message, readAgain, status, t3Code, tab } =
    await start();
  t3Code.send(message);
  await expect(status).toHaveText("Working");
  t3Code.finish("I am looking into it.", {
    pendingBackgroundTasks: [{ kind: "subagent", taskId: "1" }],
  });
  await expect(status).toHaveText("Waiting");
  await button("Show answer").click();
  await expect(answer).toHaveText("I am looking into it.");
  // A long thread is not loaded again while it waits.
  const loads = countLoads(t3Code);
  await tab.waitForTimeout(7000);
  expect(countLoads(t3Code)).toBe(loads);

  // One look that fails does not take the answer away.
  t3Code.isOpen = false;
  const asked = t3Code.requests.length;
  await readAgain();
  await expect.poll(() => t3Code.requests.length).toBeGreaterThan(asked);
  await tab.waitForTimeout(500);
  await expect(status).toHaveText("Waiting");
  await expect(answer).toHaveText("I am looking into it.");
  t3Code.isOpen = true;

  t3Code.wake();
  await expect(status).toHaveText("Working");
  t3Code.finish("Because it is new.");
  await expect(status).toHaveText("Answered");
  await expect(answer).toHaveText("Because it is new.");

  // A wake-up can also come after the answer, as when a server the agent left running stops.
  t3Code.wake();
  t3Code.finish("It is not new after all.");
  await readAgain();
  await expect(answer).toHaveText("It is not new after all.");

  // Without a new run, the agent can still come to need the user.
  t3Code.askUser();
  await readAgain();
  await expect(status).toHaveText("Needs you");
  await close();
});

test("keeps the answer when another agent's run asks the user", async () => {
  const { answer, button, close, message, status, t3Code } = await start();
  t3Code.send(message);
  await expect(status).toHaveText("Working");
  t3Code.finish("Because it is new.", {
    pendingBackgroundTasks: [{ kind: "subagent", taskId: "1" }],
  });
  await expect(status).toHaveText("Waiting");
  t3Code.relay("Status?");
  t3Code.askUser();
  await expect(status).toHaveText("Answered");
  await button("Show answer").click();
  await expect(answer).toHaveText("Because it is new.");
  await close();
});

test("is answered once the user went on, whatever the thread waits for", async () => {
  const { answer, button, close, message, status, t3Code } = await start();
  t3Code.send(message);
  t3Code.finish("Because it is new.");
  t3Code.send("Now babysit it.");
  t3Code.finish("I wait for the checks.", {
    pendingBackgroundTasks: [{ awaited: true, kind: "monitor", taskId: "1" }],
  });
  await expect(status).toHaveText("Answered");
  await button("Show answer").click();
  await expect(answer).toHaveText("Because it is new.");
  await close();
});
