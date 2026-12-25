import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { launchExtension } from "../../test/extension";
import { SESSION, startGitHub } from "../../test/github";
import { startT3Code } from "../../test/t3-code";

const FOUR_WAITING = /^Review requests\s*4$/u;
const SECRET = /secret-|ABCDEFGH2345/u;
const HANDLE = /^Reorder /u;

const expectOrder = (settings: Page, labels: string[]) =>
  expect
    .poll(() =>
      settings
        .getByRole("button", { name: HANDLE })
        .evaluateAll((handles) =>
          handles.map(({ ariaLabel }) => ariaLabel?.replace("Reorder ", ""))
        )
    )
    .toEqual(labels);

test("uses edited actions in the popup, also after a restart", async () => {
  const profile = test.info().outputPath("profile");
  const first = await launchExtension({ profile });
  await first.tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const opened = first.context.waitForEvent("page");
  const { evaluate: firstPopup } = await first.openPopup();
  await expect
    .poll(() => firstPopup("Boolean(document.querySelector('button'))"))
    .toBe(true);
  await firstPopup("document.querySelector('button').click()");
  const settings = await opened;

  await settings.getByRole("button", { name: "Edit Babysit" }).click();
  await settings.getByLabel("Name").fill("Rebase");
  await settings.getByLabel("Message").fill("Rebase {url} & fix conflicts");
  await settings.getByRole("button", { name: "Save" }).click();
  await expectOrder(settings, [
    "Open thread",
    "Rebase",
    "Catch up",
    "Handle my comments",
    "Improve evidence",
  ]);
  await first.context.close();

  const second = await launchExtension({ profile });
  await second.tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const { evaluate: popup } = await second.openPopup();
  await expect
    .poll(() =>
      popup("document.querySelectorAll('main > div button')[1]?.innerText")
    )
    .toBe("Rebase");
  const thread = second.context.waitForEvent("page");
  await popup("document.querySelectorAll('main > div button')[1].click()");
  await expect(await thread).toHaveURL(
    "https://app.t3.codes/new?pr=octo-org/hello-world/123&prompt=Rebase%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123%20%26%20fix%20conflicts"
  );
  await second.context.close();
});

test("adds, moves, removes and restores actions", async () => {
  const { context, settingsUrl, tab } = await launchExtension();
  await tab.goto(settingsUrl);

  await tab.getByRole("button", { name: "Add action" }).click();
  await tab.getByLabel("Name").fill("Babysit");
  await tab.getByRole("button", { name: "Save" }).click();
  await expect(tab.getByText("Another action has this name.")).toBeVisible();
  await expect(tab.getByLabel("Name")).toBeFocused();
  await tab.getByLabel("Name").fill("Rebase");
  await expect(tab.getByText("Another action has this name.")).toBeHidden();
  await tab.getByLabel("Message").fill("Rebase {url}");
  await tab.getByRole("button", { name: "Save" }).click();
  await expectOrder(tab, [
    "Open thread",
    "Babysit",
    "Catch up",
    "Handle my comments",
    "Improve evidence",
    "Rebase",
  ]);

  await expect(tab.getByRole("button", { name: "Add action" })).toBeFocused();
  await tab.getByRole("button", { name: "Reorder Rebase" }).focus();
  await tab.keyboard.press("Space");
  await expect(
    tab.getByText("Rebase was moved over droppable area Rebase")
  ).toBeAttached();
  // A key pressed in the same frame as the pick-up is ignored, so press until it moves.
  await expect(async () => {
    await tab.keyboard.press("ArrowUp");
    await expect(
      tab.getByText("Rebase was moved over droppable area Improve evidence")
    ).toBeAttached({ timeout: 1000 });
  }).toPass();
  await tab.keyboard.press("Space");
  await expectOrder(tab, [
    "Open thread",
    "Babysit",
    "Catch up",
    "Handle my comments",
    "Rebase",
    "Improve evidence",
  ]);
  await expect(
    tab.getByRole("button", { name: "Reorder Rebase" })
  ).toBeFocused();

  await tab
    .getByRole("button", { name: "Reorder Catch up" })
    .dragTo(tab.getByRole("button", { name: "Reorder Open thread" }), {
      steps: 10,
    });
  const moved = [
    "Catch up",
    "Open thread",
    "Babysit",
    "Handle my comments",
    "Rebase",
    "Improve evidence",
  ];
  await expectOrder(tab, moved);
  await tab.reload();
  await expectOrder(tab, moved);

  await tab.getByRole("button", { name: "Remove Babysit" }).click();
  await tab.getByRole("button", { name: "Cancel" }).click();
  await expectOrder(tab, moved);
  await tab.getByRole("button", { name: "Remove Babysit" }).click();
  await tab.getByRole("button", { exact: true, name: "Remove" }).click();
  await expectOrder(
    tab,
    moved.filter((label) => label !== "Babysit")
  );

  await tab.getByRole("button", { name: "Restore defaults" }).click();
  await tab.getByRole("button", { exact: true, name: "Restore" }).click();
  await expectOrder(tab, [
    "Open thread",
    "Babysit",
    "Catch up",
    "Handle my comments",
    "Improve evidence",
  ]);

  await context.close();
});

test("opens the desktop app from the current tab", async () => {
  const {
    context,
    expectPopupClosed,
    openPopup,
    pressShortcut,
    settingsUrl,
    tab,
    worker,
  } = await launchExtension();
  await tab.goto(settingsUrl);

  await tab.getByRole("button", { name: "Edit Babysit" }).click();
  await tab.getByLabel("Message").fill("");
  await tab.getByRole("button", { name: "Save" }).click();
  await expect(
    tab.getByText("Opens the thread without a message.")
  ).toHaveCount(2);
  await expect(
    tab.getByRole("radio", { name: "T3 Code in the browser" })
  ).toBeChecked();
  await tab.getByRole("radio", { name: "T3 Code desktop app" }).click();
  await tab.reload();
  await expect(
    tab.getByRole("radio", { name: "T3 Code desktop app" })
  ).toBeChecked();

  await tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const { evaluate: popup } = await openPopup();
  await expect
    .poll(() =>
      popup("document.querySelectorAll('main > div button')[0]?.innerText")
    )
    .toBe("Open thread");
  // The link would start the real app, so this records the call instead.
  const record = `[globalThis.browser, chrome].filter(Boolean).every(({ tabs }) =>
    ["create", "update"].every((name) => {
      const save = (...args) => chrome.storage.local.set({ call: [name, ...args] });
      tabs[name] = save;
      return tabs[name] === save;
    })
  )`;
  const expectCall = async (url: string) => {
    await expect
      .poll(() =>
        worker.evaluate("chrome.storage.local.get('call').then((r) => r.call)")
      )
      .toEqual(["update", { url }]);
    await worker.evaluate("chrome.storage.local.remove('call')");
  };
  expect(await popup(record)).toBe(true);
  await popup("document.querySelectorAll('main > div button')[2].click()");
  await expectCall(
    "t3code://new?pr=octo-org/hello-world/123&prompt=Catch%20me%20up%20on%20this%20pull%20request%3A%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123"
  );
  await expectPopupClosed();

  expect(await worker.evaluate(record)).toBe(true);
  await pressShortcut();
  await expectCall("t3code://new?pr=octo-org/hello-world/123");

  await context.close();
});

test("turns the review count on and off", async () => {
  const github = await startGitHub();
  const {
    allowGitHub,
    context,
    expectBadge,
    expectPopupClosed,
    openPopup,
    settingsUrl,
    tab,
    worker,
  } = await launchExtension({ githubPort: github.port });
  await context.addCookies([SESSION]);
  await tab.goto(settingsUrl);
  const toggle = tab.getByRole("switch", {
    name: "Ask agent and review count",
  });
  const hasAccess = () =>
    worker.evaluate(
      `chrome.permissions.contains({ origins: ["https://github.com/*"] })`
    );

  const help = tab.getByText("The keyboard shortcut runs the first one");
  await expect(help).toHaveText("The keyboard shortcut runs the first one.");

  // Stands in for the user pressing Deny, which no test can click.
  await tab.evaluate("chrome.permissions.request = async () => false");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(await hasAccess()).toBe(false);
  expect(github.requests).toEqual([]);

  await allowGitHub();
  await tab.reload();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(help).toHaveText(
    "The keyboard shortcut runs the first one, unless you have lines selected."
  );
  await expectBadge("3");
  expect(new Set(github.requests)).toEqual(
    new Set([
      "GET /search?q=is%3Aopen+is%3Apr+archived%3Afalse+user-review-requested%3A%40me&type=pullrequests",
    ])
  );
  await tab.reload();
  await expect(toggle).toBeChecked();

  // The next alarm, without the wait.
  github.count = 12;
  expect(
    await worker.evaluate(
      "chrome.alarms.get('review-count').then((alarm) => alarm.periodInMinutes)"
    )
  ).toBe(5);
  await worker.evaluate(
    "chrome.alarms.create('review-count', { when: Date.now() })"
  );
  await expectBadge("12");

  github.count = 4;
  await tab.goto("https://github.com/octo-org/hello-world/pull/123");
  const popup = await openPopup();
  await expect
    .poll(() => popup.evaluate("document.querySelector('a')?.innerText"))
    .toMatch(FOUR_WAITING);
  await expectBadge("4");
  await popup.evaluate("setTimeout(close)");
  await expectPopupClosed();

  await context.clearCookies();
  const signedOut = await openPopup();
  await expectBadge("");
  await expect
    .poll(() => signedOut.evaluate("document.querySelector('a')?.innerText"))
    .toBe("Review requests");
  await signedOut.evaluate("setTimeout(close)");
  await expectPopupClosed();

  await context.addCookies([SESSION]);
  await tab.goto(settingsUrl);
  await worker.evaluate(
    "chrome.alarms.create('review-count', { when: Date.now() })"
  );
  await expectBadge("4");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expectBadge("");
  expect(await hasAccess()).toBe(false);

  // Chrome's own settings can give and take the access while this page is open.
  await allowGitHub();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await worker.evaluate(
    `chrome.permissions.remove({ origins: ["https://github.com/*"] })`
  );
  await expect(toggle).not.toBeChecked();
  await expectBadge("");

  await context.close();
  github.close();
});

/** Reads what Pogo keeps of the connection. */
const READ_CONNECTION = `new Promise((done) => {
  const opening = indexedDB.open("t3-code", 1);
  opening.onsuccess = () => {
    const all = opening.result.transaction("connection").objectStore("connection").getAll();
    all.onsuccess = () => {
      opening.result.close();
      done(all.result);
    };
  };
})`;
const ENVIRONMENT = "GET /.well-known/t3/environment";
const TICKET = "POST /api/auth/websocket-ticket/rpc";

test("connects to T3 Code only on this computer, and only to read", async () => {
  const t3Code = await startT3Code();
  const { context, settingsUrl, tab, worker } = await launchExtension({
    t3Port: t3Code.port,
  });
  await tab.goto(settingsUrl);
  await tab.getByRole("switch", { name: "Answers from T3 Code" }).click();
  const field = tab.getByLabel("Code from T3 Code");
  const tryCode = async (code: string, problem: string) => {
    await field.fill(code);
    await tab.getByRole("button", { name: "Connect" }).click();
    await expect(tab.getByText(problem)).toBeVisible();
    await expect(field).toBeFocused();
  };

  await worker.evaluate(`
    self.asked = [];
    self.send = fetch;
    self.fetch = (url, init) => {
      asked.push(String(url));
      return send(url, init);
    };
  `);
  await tryCode("Hello", "This isn’t a code from T3 Code.");
  const other = "This link is for other devices.";
  await tryCode("http://192.168.1.20:3773/pair#token=ABCDEFGH2345", other);
  await tryCode("https://127.0.0.1:3773/pair#token=ABCDEFGH2345", other);
  await tryCode("http://localhost@example.com/pair#token=ABCDEFGH2345", other);
  expect(await worker.evaluate("self.asked")).toEqual([]);

  t3Code.isOpen = false;
  await tryCode("ABCDEFGH2345", "T3 Code isn’t answering.");
  t3Code.isOpen = true;
  t3Code.protocol = 3;
  await tryCode("ABCDEFGH2345", "Pogo doesn’t work with this version");
  // Another program or version there never gets to see the code.
  expect(new Set(t3Code.requests)).toEqual(new Set([ENVIRONMENT]));
  t3Code.protocol = 2;
  await tryCode("ZZZZZZZZZZZZ", "This code has expired.");
  t3Code.scope = "orchestration:read orchestration:operate";
  await tryCode("ABCDEFGH2345", "This code didn’t connect.");
  expect(await tab.evaluate(READ_CONNECTION)).toEqual([]);

  t3Code.scope = "orchestration:read";
  t3Code.codes.add("JKLMNPQR6789");
  await field.fill("http://127.0.0.1:3773/pair#token=JKLMNPQR6789");
  await tab.keyboard.press("Enter");
  await expect(tab.getByText("Connected")).toBeFocused();
  await context.close();
  t3Code.close();
});

test("forgets the connection when the user or T3 Code ends it", async () => {
  const t3Code = await startT3Code();
  t3Code.codes.add("JKLMNPQR6789");
  const { connect, context, settingsUrl, tab, worker } = await launchExtension({
    t3Port: t3Code.port,
  });
  await connect();
  await tab.goto(settingsUrl);
  await expect(tab.getByText("Connected")).toBeVisible();
  expect(await tab.evaluate(READ_CONNECTION)).toHaveLength(1);
  // The scripts on GitHub's pages can read all of this.
  expect(
    await worker.evaluate(
      "Promise.all([chrome.storage.local.get(), chrome.storage.session.get(), chrome.storage.sync.get()]).then(JSON.stringify)"
    )
  ).not.toMatch(SECRET);

  const toggle = tab.getByRole("switch", { name: "Answers from T3 Code" });
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(tab.getByText("Connected")).toBeHidden();
  expect(await tab.evaluate(READ_CONNECTION)).toEqual([]);
  const asked = t3Code.requests.length;
  await tab.reload();
  await expect(toggle).not.toBeChecked();
  expect(t3Code.requests).toHaveLength(asked);

  await connect("JKLMNPQR6789");
  // Another program on its port cannot end the connection.
  t3Code.isOther = true;
  await tab.reload();
  await expect(tab.getByText("No answer from T3 Code")).toBeVisible();
  t3Code.isOther = false;
  t3Code.endConnections();
  await tab.reload();
  await expect(tab.getByText("T3 Code ended this connection.")).toBeVisible();
  expect(await tab.evaluate(READ_CONNECTION)).toEqual([]);
  await context.close();
  t3Code.close();
});

test("shows the connection as it is in every tab", async () => {
  const t3Code = await startT3Code();
  const { connect, context, settingsUrl, tab } = await launchExtension({
    t3Port: t3Code.port,
  });
  await tab.goto(settingsUrl);
  const toggle = tab.getByRole("switch", { name: "Answers from T3 Code" });
  const comeBack = () => tab.evaluate(() => dispatchEvent(new Event("focus")));

  // Turned off before T3 Code answers, it does not connect after all.
  const { promise, resolve } = Promise.withResolvers<void>();
  t3Code.wait = promise;
  await toggle.click();
  await tab.getByLabel("Code from T3 Code").fill("ABCDEFGH2345");
  await tab.keyboard.press("Enter");
  await expect.poll(() => t3Code.requests).toContain("POST /oauth/token");
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  resolve();
  await toggle.click();
  await expect(tab.getByRole("button", { name: "Connect" })).toBeEnabled();
  await expect(tab.getByRole("alert")).toHaveCount(0);
  expect(await tab.evaluate(READ_CONNECTION)).toEqual([]);
  await toggle.click();

  t3Code.codes.add("JKLMNPQR6789");
  await connect("JKLMNPQR6789");
  await comeBack();
  await expect(tab.getByText("Connected")).toBeVisible();
  await expect(toggle).toBeChecked();

  const other = await context.newPage();
  await other.goto(settingsUrl);
  await other.getByRole("button", { name: "Disconnect" }).click();
  await expect(other.getByText("Connected")).toBeHidden();
  await comeBack();
  await expect(tab.getByText("Connected")).toBeHidden();
  await expect(toggle).not.toBeChecked();

  // A late answer about an ended connection leaves the one that replaced it.
  t3Code.codes.add("BCDEFGHJ2345").add("CDEFGHJK2345");
  await connect("BCDEFGHJ2345");
  await comeBack();
  await expect(tab.getByText("Connected")).toBeVisible();
  const late = Promise.withResolvers<void>();
  t3Code.wait = late.promise;
  const seen = t3Code.requests.length;
  await comeBack();
  await expect.poll(() => t3Code.requests.slice(seen)).toContain(TICKET);
  t3Code.wait = undefined;
  t3Code.endConnections();
  await tab.getByRole("button", { name: "Disconnect" }).click();
  await toggle.click();
  await tab.getByLabel("Code from T3 Code").fill("CDEFGHJK2345");
  await tab.keyboard.press("Enter");
  await expect(tab.getByText("Connected")).toBeFocused();
  late.resolve();
  await tab.waitForTimeout(500);
  expect(await tab.evaluate(READ_CONNECTION)).toHaveLength(1);
  await tab.getByRole("button", { name: "Disconnect" }).click();

  // One click brings the window back and disconnects. The look at the connection ends first.
  t3Code.codes.add("STUVWXYZ2345");
  await connect("STUVWXYZ2345");
  await comeBack();
  await expect(tab.getByText("Connected")).toBeVisible();
  await tab.evaluate(`{
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    let look;
    chrome.runtime.sendMessage = async (request) => {
      if (request.type === "checkConnection") {
        look = send(request);
        return look;
      }
      await look;
      await new Promise((done) => setTimeout(done, 200));
      return send(request);
    };
    dispatchEvent(new Event("focus"));
    [...document.querySelectorAll("button")].find(({ textContent }) => textContent === "Disconnect").click();
  }`);
  await expect.poll(() => tab.evaluate(READ_CONNECTION)).toEqual([]);
  await expect(toggle).not.toBeChecked();
  await expect(tab.getByRole("button", { name: "Connect" })).toHaveCount(0);
  await context.close();
  t3Code.close();
});
