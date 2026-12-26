import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import {
  BASE,
  drag,
  FILES,
  FIRST,
  HEAD,
  launch,
  NEW_CODE,
  OLD_CODE,
  REPO,
  SECOND,
  waitForPogo,
} from "../../test/ask-page";
import {
  buildChanges,
  CLASSIC_SPLIT,
  CLASSIC_UNIFIED,
  NEWER_SPLIT,
  NEWER_UNIFIED,
} from "../../test/diff-page";
import { launchExtension } from "../../test/extension";

test("asks about dragged lines and keeps the draft until it is done", async () => {
  const { askButton, bar, card, context, field, getDraft, show, tab } =
    await launch();
  await show(FILES, CLASSIC_SPLIT);
  await waitForPogo(tab, "new 12");
  await tab.getByText("Description").click({ clickCount: 3 });
  await expect(askButton).toHaveCount(0);

  await drag(tab, "new 12", "new 13");
  await expect(askButton).toBeVisible();
  await expect(tab.locator("body")).toBeFocused();
  await askButton.click();
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("placeholder", "Ask about lines 12-13");
  expect(
    await tab.evaluate(() =>
      [...(CSS.highlights.get("pogo-lines") ?? [])].map(String)
    )
  ).toEqual(["new 12", "new 13"]);
  const draft = tab.getByRole("button", { name: "Draft in T3 Code" });
  await expect(draft).toBeDisabled();

  await tab.evaluate(() => {
    for (const target of [window, document]) {
      for (const type of ["keydown", "keypress", "keyup"]) {
        target.addEventListener(
          type,
          () => {
            document.body.dataset.heard = `${document.body.dataset.heard ?? ""} ${type}`;
          },
          { capture: true }
        );
      }
    }
  });
  await tab.keyboard.type("Why {url}?");
  await tab.keyboard.press("Shift+Enter");
  await tab.keyboard.type("s/t");
  await expect(tab.locator("body")).not.toHaveAttribute("data-heard");
  await tab.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
  // The box is gone by the time the key comes up again.
  await expect(tab.locator("body")).toHaveAttribute(
    "data-heard",
    " keyup keyup"
  );
  await askButton.click();
  await expect(field).toHaveValue("Why {url}?\ns/t");

  const message = `About src/first.ts, lines 12-13: ${FILES}#diff-0aR12-R13\n\nWhy {url}?\ns/t`;
  expect(await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))).toBe(
    message
  );
  await tab.bringToFront();
  await expect(field).toHaveCount(0);
  await expect(card("lines 12-13")).toContainText("Why {url}?");
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  await expect(bar).toBeFocused();
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(card("lines 12-13")).toHaveCount(0);
  await expect(bar).toBeHidden();
  await expect(askButton).toHaveCount(0);
  await drag(tab, "old 1", "old 2");
  await askButton.click();
  await expect(field).toHaveValue("");
  await field.fill("Why?");
  expect(await getDraft(() => draft.click())).toBe(
    `About src/first.ts, old lines 1-2: ${FILES}#diff-0aL1-L2\n\nWhy?`
  );
  await context.close();
});

test("drafts a question once, and again only after an edit", async () => {
  const {
    askButton,
    bar,
    card,
    context,
    failNextTab,
    field,
    getDraft,
    show,
    tab,
  } = await launch();
  const threads: Page[] = [];
  context.on("page", (page) => threads.push(page));
  const status = bar.getByRole("status");
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await askButton.click();
  await field.fill("Why?");
  const about = `About src/after.ts, line 4: ${FILES}#diff-0bR4\n\n`;
  const draft = tab.getByRole("button", { name: "Draft in T3 Code" });

  // The question is safe on its card, one click away from another try.
  await failNextTab();
  await draft.click();
  await expect(status).toHaveText("T3 Code did not open");
  await expect(card("line 4")).toContainText("Why?");
  await expect(draft).toHaveCount(0);
  expect(
    await getDraft(() =>
      bar.getByRole("button", { name: "Try again" }).dblclick()
    )
  ).toBe(`${about}Why?`);
  await tab.bringToFront();
  await expect(status).toHaveText("Opened in T3 Code");
  await expect(draft).toHaveCount(0);
  expect(
    await getDraft(() =>
      bar.getByRole("button", { name: "Open thread" }).click()
    )
  ).toBeNull();
  await expect(status).toHaveText("Opened in T3 Code");
  expect(threads).toHaveLength(2);

  await tab.bringToFront();
  await bar.getByRole("button", { name: "Edit questions" }).click();
  await card("line 4").getByRole("button", { name: "Edit question" }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Why?");
  await tab.keyboard.type(" And how?");
  expect(await getDraft(() => draft.dblclick())).toBe(`${about}Why? And how?`);

  // The next question starts over.
  await tab.bringToFront();
  await tab.evaluate(() => history.replaceState(null, "", "#diff-0bR5"));
  await askButton.click();
  await expect(field).toHaveValue("");
  await field.fill("This one?");
  expect(await getDraft(() => draft.click())).toBe(
    `About src/after.ts, line 5: ${FILES}#diff-0bR5\n\nThis one?`
  );
  await tab.bringToFront();
  await expect(card("line 5")).toBeVisible();
  await expect(card("line 4")).toHaveCount(0);
  expect(threads).toHaveLength(4);
  await context.close();
});

test("keeps the text when the question cannot be saved", async () => {
  const {
    askButton,
    bar,
    context,
    field,
    getDraft,
    show,
    status,
    tab,
    worker,
  } = await launch();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await askButton.click();
  await field.fill("Why?");
  await worker.evaluate(
    "globalThis.save = chrome.storage.local.set; chrome.storage.local.set = () => Promise.reject(new Error('full'))"
  );
  await tab.keyboard.press("ControlOrMeta+Enter");
  await expect(status).toHaveText("T3 Code did not open");
  await expect(field).toHaveValue("Why?");
  expect(context.pages()).toHaveLength(1);

  await worker.evaluate("chrome.storage.local.set = globalThis.save");
  expect(
    await getDraft(() => tab.getByRole("button", { name: "Try again" }).click())
  ).toContain("\n\nWhy?");
  await tab.bringToFront();
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  await context.close();
});

test("cancels a question, also while editing a drafted one", async () => {
  const { askButton, bar, card, context, field, getDraft, show, tab } =
    await launch();
  const cancel = tab.getByRole("button", { name: "Cancel" });
  await show(FILES, CLASSIC_SPLIT);
  await waitForPogo(tab, "new 12");
  await drag(tab, "new 12", "new 13");
  await askButton.click();
  await field.fill("Why?");
  await tab.keyboard.press("Escape");
  await askButton.click();
  await expect(field).toHaveValue("Why?");
  await cancel.click();
  await expect(cancel).toHaveCount(0);
  await expect(askButton).toHaveCount(0);
  expect(await tab.evaluate(() => CSS.highlights.has("pogo-lines"))).toBe(
    false
  );
  await drag(tab, "new 12", "new 13");
  await askButton.click();
  await expect(field).toHaveValue("");

  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await askButton.click();
  await field.fill("Why?");
  await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"));
  await tab.bringToFront();
  await expect(cancel).toHaveCount(0);
  expect(new URL(tab.url()).hash).toBe("");
  await bar.getByRole("button", { name: "Edit questions" }).click();
  await card("line 4").getByRole("button", { name: "Edit question" }).click();
  await field.fill("Something else");
  await tab.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await tab.keyboard.press("Enter");
  await expect(cancel).toHaveCount(0);
  await expect(card("line 4")).toContainText("Why?");
  expect(context.pages()).toHaveLength(1);
  await context.close();
});

test("puts the button where the pointer let go", async () => {
  const { askButton, context, field, show, tab } = await launch();
  const wide =
    "<style>table { border-collapse: collapse; width: 100% } .blob-code, [data-line-anchor] { height: 20px } code { display: block; padding-left: 20px; position: relative } [data-diff-text-marker] { left: 0; position: absolute }</style>";
  await tab.setViewportSize({ height: 400, width: 1920 });
  const middle = async (text: string, left: number) => {
    const box = await tab.getByText(text, { exact: true }).boundingBox();
    return {
      x: (box?.x ?? 0) + left,
      y: (box?.y ?? 0) + (box?.height ?? 0) / 2,
    };
  };
  /** Says where the button is, seen from a point, and that nothing covers it. */
  const look = async (from: { x: number; y: number }) => {
    await expect(askButton).toBeInViewport({ ratio: 1 });
    // Playwright presses it only where nothing covers it.
    await askButton.click({ trial: true });
    const box = await askButton.boundingBox();
    if (!box) {
      throw new Error("There is no button");
    }
    return {
      across: Math.round(
        Math.max(box.x - from.x, from.x - box.x - box.width, 0)
      ),
      down: Math.round(
        box.y > from.y
          ? box.y - from.y
          : Math.min(box.y + box.height - from.y, 0)
      ),
    };
  };
  const release = async (from: string, to: string, left: number) => {
    await tab.getByText("Description").click();
    // It may cover the line this drag starts on.
    await expect(askButton).toHaveCount(0);
    const start = await middle(from, 20);
    const end = await middle(to, left);
    await tab.mouse.move(start.x, start.y);
    await tab.mouse.down();
    await tab.mouse.move(end.x, end.y, { steps: 5 });
    await tab.mouse.up();
    return end;
  };

  for (const html of [CLASSIC_SPLIT, NEWER_UNIFIED]) {
    const [first, middleLine, last] =
      html === CLASSIC_SPLIT
        ? ["new 11", "new 12", "new 13"]
        : ["removed", "added", "kept"];
    // biome-ignore lint/performance/noAwaitInLoops: one tab, one page at a time
    await show(FILES, `${wide}${html}`);
    await waitForPogo(tab, first);
    expect(await look(await release(first, middleLine, 25))).toEqual({
      across: 0,
      down: 8,
    });
    // Up, at the first line. It is still there after the box was open.
    const up = await release(last, middleLine, 2);
    expect(await look(up)).toEqual({ across: 0, down: -8 });
    await askButton.click();
    await expect(field).toBeVisible();
    await tab.keyboard.press("Escape");
    expect(await look(up)).toEqual({ across: 0, down: -8 });
    // Under the last line the file ends, so it goes beside the pointer.
    expect(await look(await release(first, last, 25))).toEqual({
      across: 8,
      down: 0,
    });
  }

  await show(FILES, `${wide}${CLASSIC_SPLIT}`);
  const line = await middle("new 12", 10);
  await tab.mouse.click(line.x, line.y, { clickCount: 3, delay: 20 });
  expect((await look(line)).down).toBeGreaterThanOrEqual(8);
  await expect(field).toHaveCount(0);

  // Without a pointer it is at the start of the code.
  await show(`${FILES}#diff-0bR4`, `${wide}${NEWER_UNIFIED}`);
  const code = await tab.locator("[data-line-anchor$=R4]").boundingBox();
  const button = await askButton.boundingBox();
  expect(button?.x).toBeCloseTo(code?.x ?? 0, 0);
  expect(button?.y).toBeCloseTo((code?.y ?? 0) + (code?.height ?? 0), 0);

  // Picked upward by the numbers, it is above the number clicked last, also once GitHub draws the lines again.
  await tab.locator("td:has(+ [data-line-anchor$=R4])").click();
  await tab.evaluate(() => history.replaceState(null, "", "#diff-0bR4-R5"));
  const expectAbove = () =>
    expect
      .poll(async () => {
        const above = await askButton.boundingBox();
        return above && [above.x, above.y + above.height];
      })
      .toEqual([code?.x, code?.y]);
  await expectAbove();
  await tab.evaluate(() => {
    const rows = document.querySelector("tbody");
    rows?.replaceChildren(
      ...[...rows.children]
        .filter((row) => !row.querySelector("pogo-ask"))
        .map((row) => row.cloneNode(true))
    );
  });
  await expectAbove();
  await context.close();
});

test("shows the shortcut that is set", async () => {
  const { askButton, context, setShortcut, show, tab, worker } = await launch();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await expect(askButton).toHaveText(
    `Ask agent${await worker.evaluate(
      "chrome.commands.getAll().then((all) => all.find(({ name }) => name === 'run-first-action').shortcut)"
    )}`
  );
  await expect(askButton.locator("kbd")).toContainText("P");

  // Playwright lets every tab think it is the one in front.
  await (await context.newCDPSession(tab)).send(
    "Emulation.setFocusEmulationEnabled",
    { enabled: false }
  );
  await setShortcut("Alt+K");
  await tab.bringToFront();
  await expect(askButton.locator("kbd")).toContainText("K");
  await setShortcut("");
  await tab.bringToFront();
  await expect(askButton).toHaveText("Ask agent");
  await context.close();
});

test("asks on every kind of files page", async () => {
  const { askButton, bar, context, field, getDraft, show, tab } =
    await launch();
  for (const [html, from, to, about] of [
    [
      CLASSIC_UNIFIED,
      "removed",
      "added",
      "src/first.ts, old line 4 to new line 4: #diff-0aL4-R4",
    ],
    [
      NEWER_UNIFIED,
      "removed",
      "added",
      "src/after.ts, old line 4 to new line 4: #diff-0bL4-R4",
    ],
    [NEWER_SPLIT, "added", "new", "src/after.ts, lines 4-5: #diff-0bR4-R5"],
  ] as const) {
    // biome-ignore lint/performance/noAwaitInLoops: one tab, one page at a time
    await show(FILES, html);
    await waitForPogo(tab, from);
    await drag(tab, from, to);
    await askButton.click();
    await field.fill("Why?");
    expect(
      await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))
    ).toBe(`About ${about.replace("#", `${FILES}#`)}\n\nWhy?`);
    await tab.bringToFront();
    await bar.getByRole("button", { name: "Done" }).click();
    await expect(bar).toBeHidden();
  }
  await context.close();
});

test("keeps the question while GitHub redraws, and lets other lines take over", async () => {
  const { askButton, context, field, show, tab } = await launch();
  await show(
    `${FILES}#diff-0bR4-R5`,
    `<style>@media (prefers-color-scheme: dark) { html { color-scheme: dark } }</style>${NEWER_UNIFIED}`
  );
  await askButton.click();
  await expect(tab.locator("pogo-ask .dark")).toHaveCount(0);
  await tab.emulateMedia({ colorScheme: "dark" });
  await expect(tab.locator("pogo-ask .dark")).toBeVisible();
  await tab.keyboard.type("Why ");
  await tab.evaluate(() => {
    const rows = document.querySelector("table tbody");
    const html = [...(rows?.children ?? [])]
      .filter((row) => !row.querySelector("pogo-ask"))
      .map((row) => row.outerHTML)
      .join("");
    rows?.replaceChildren();
    requestAnimationFrame(() =>
      requestAnimationFrame(() => rows?.insertAdjacentHTML("beforeend", html))
    );
  });
  await expect(field).toBeFocused();
  await tab.keyboard.type("two?");
  await expect(field).toHaveValue("Why two?");
  await expect(field).toHaveAttribute("placeholder", "Ask about lines 4-5");

  // Tab leaves the box, and a redraw does not pull the focus back.
  await tab.getByText("Description").evaluate((text) => {
    text.tabIndex = 0;
    text.focus();
    text.append(" ");
  });
  await expect(tab.getByText("Description")).toBeFocused();

  await tab.getByText("Description").click();
  await expect(field).toBeVisible();
  await drag(tab, "removed", "removed");
  await tab.getByText("removed").click({ clickCount: 3 });
  await askButton.click();
  await expect(field).toHaveAttribute("placeholder", "Ask about old line 4");
  await expect(field).toHaveValue("Why two?");

  // Dragged lines that GitHub draws again are not selected any more.
  await tab.keyboard.press("Escape");
  await expect(askButton).toBeVisible();
  await tab.evaluate(() => history.replaceState(null, "", location.pathname));
  await tab.getByText("Description").click();
  await expect(askButton).toHaveCount(0);
  await tab.getByText("removed").click({ clickCount: 3 });
  await expect(askButton).toBeVisible();
  await tab.evaluate(() => {
    for (const row of document.querySelectorAll("tr:not(:has(pogo-ask))")) {
      row.replaceWith(row.cloneNode(true));
    }
  });
  await expect(askButton).toHaveCount(0);
  await tab.getByText("removed").click({ clickCount: 3 });
  await askButton.click();
  await expect(field).toHaveValue("Why two?");

  // A question that just fits one line is too long for a range.
  const draft = tab.getByRole("button", { name: "Draft in T3 Code" });
  await field.fill("y".repeat(Number(await field.getAttribute("maxlength"))));
  await expect(draft).toBeEnabled();
  await tab.getByText("removed").click({ position: { x: 1, y: 5 } });
  await tab.getByText("added").click({ modifiers: ["Shift"] });
  await askButton.click();
  await expect(field).toHaveAttribute(
    "placeholder",
    "Ask about old line 4 to new line 4"
  );
  await expect(draft).toBeDisabled();
  await context.close();
});

test("follows GitHub between pages without a reload", async () => {
  const { askButton, context, show, tab } = await launch();
  const go = (address: string) =>
    tab.evaluate((next) => history.pushState(null, "", next), address);
  await show("https://github.com/octo-org/hello-world/issues", NEWER_UNIFIED);
  await tab.getByText("kept").click({ clickCount: 3 });
  await go("/octo-org/hello-world/issues#diff-0bR5");
  await expect(askButton).toHaveCount(0);

  await go("/octo-org/hello-world/pull/123/files#diff-0bR5");
  await expect(askButton).toBeVisible();
  await go("/octo-org/hello-world/pulls");
  await expect(askButton).toHaveCount(0);
  await context.close();
});

test("opens the box from the shortcut when lines are selected", async () => {
  const { askButton, context, field, getDraft, pressShortcut, show, tab } =
    await launch();
  await show(`${FILES}#diff-0bR4-R5`, NEWER_UNIFIED);
  await expect(askButton).toBeVisible();
  await pressShortcut();
  await expect(field).toBeFocused();
  expect(context.pages()).toHaveLength(1);

  await show(FILES, NEWER_UNIFIED);
  expect(await getDraft(pressShortcut)).toBeNull();

  // A line the address points at, but GitHub does not show.
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await expect(askButton).toBeVisible();
  await tab.evaluate(() => {
    location.hash = "diff-0bR500";
  });
  await expect(askButton).toHaveCount(0);
  expect(await getDraft(pressShortcut)).toBeNull();
  await context.close();
});

/** Takes the lines off the page, as GitHub does with those far away. Returns a way to bring them back. */
const scrollAway = async (tab: Page) => {
  const rows = await tab.locator("tbody").evaluateHandle((body) => {
    const away = [...body.children].filter(
      (row) => !row.querySelector("pogo-ask")
    );
    body.replaceChildren();
    return away;
  });
  await expect(tab.locator("pogo-ask")).toHaveCount(0);
  return () =>
    rows.evaluate((away) =>
      document.querySelector("tbody")?.replaceChildren(...away)
    );
};

test("opens no thread from the shortcut while the lines are scrolled away", async () => {
  const { askButton, context, field, pressShortcut, show, tab } =
    await launch();
  const expectNoThread = async () => {
    const opened = context.waitForEvent("page", { timeout: 1000 });
    await Promise.all([
      expect(opened).rejects.toThrow("Timeout"),
      pressShortcut(),
    ]);
  };
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await askButton.click();
  await field.fill("Why?");
  await tab.getByText("Description").click();
  const scrollBack = await scrollAway(tab);
  await expectNoThread();
  await scrollBack();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Why?");

  // A new box waits for the lines, because it finds their commit as it opens.
  await tab.keyboard.press("Escape");
  await expect(askButton).toBeVisible();
  const scrollBackAgain = await scrollAway(tab);
  await expectNoThread();
  await scrollBackAgain();
  await expect(askButton).toBeVisible();
  await pressShortcut();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Why?");
  await context.close();
});

test("leaves the focus alone when the user types elsewhere before the lines are back", async () => {
  const { askButton, context, field, pressShortcut, show, tab } =
    await launch();
  await show(
    `${FILES}#diff-0bR4`,
    `${NEWER_UNIFIED}<textarea aria-label="Comment"></textarea>`
  );
  await askButton.click();
  await field.fill("Why?");
  const comment = tab.getByRole("textbox", { name: "Comment" });
  await comment.click();
  const scrollBack = await scrollAway(tab);
  await pressShortcut();
  await comment.pressSequentially("Nice");
  await scrollBack();
  await expect(field).toHaveValue("Why?");
  await expect(comment).toBeFocused();
  await expect(comment).toHaveValue("Nice");
  await context.close();
});

test("keeps the button when the menu of the browser opens", async () => {
  const { askButton, context, show, tab } = await launch();
  await show(FILES, CLASSIC_SPLIT);
  await tab.getByText("new 12").click({ clickCount: 3 });
  await expect(askButton).toBeVisible();
  await tab.getByText("new 12").hover();
  // The menu takes the rest of the click, so the page never hears that it ended.
  await tab.mouse.down({ button: "right" });
  await tab.waitForTimeout(500);
  await expect(askButton).toBeVisible();
  await context.close();
});

test("comes and goes with the switch in open tabs, and survives an update", async () => {
  const { context, show, switchAccess, tab, update } = await launchExtension();
  const askButton = tab.getByRole("button", { name: "Ask agent" });
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await expect(tab.getByText("added")).toBeVisible();
  await expect(askButton).toHaveCount(0);

  await switchAccess(true);
  await expect(askButton).toHaveCount(1);
  await switchAccess(false);
  await expect(askButton).toHaveCount(0);
  await expect(tab.locator("tr")).toHaveCount(4);
  await tab.reload();
  await expect(tab.getByText("added")).toBeVisible();
  await expect(askButton).toHaveCount(0);

  await switchAccess(true);
  await expect(askButton).toHaveCount(1);
  await tab
    .locator("pogo-ask")
    .evaluate((old) => old.setAttribute("data-old", ""));
  await update();
  await expect(tab.locator("pogo-ask:not([data-old])")).toHaveCount(1);
  await expect(tab.locator("pogo-ask")).toHaveCount(1);
  await tab.reload();
  await expect(askButton).toHaveCount(1);
  await context.close();
});

test("takes the script that Chrome kept but does not list yet as it starts", async () => {
  const { context, expectTabsTold, worker } = await launch();
  await expectTabsTold(true);
  expect(
    await worker.evaluate(`(async () => {
      const failed = [];
      self.addEventListener("unhandledrejection", ({ reason }) =>
        failed.push(reason.message)
      );
      self.list = chrome.scripting.getRegisteredContentScripts;
      chrome.scripting.getRegisteredContentScripts = async () => {
        chrome.scripting.getRegisteredContentScripts = self.list;
        return [];
      };
      chrome.runtime.onStartup.dispatch();
      await navigator.locks.request("ask", () => null);
      await new Promise((done) => setTimeout(done, 100));
      return { failed, kept: (await self.list()).length };
    })()`)
  ).toEqual({ failed: [], kept: 1 });
  await context.close();
});

test("starts on a page that loads while the switch turns on", async () => {
  const { context, holdSwitchOn, show, switchAccess, tab } =
    await launchExtension();
  const { reached, release } = await holdSwitchOn("before");
  await switchAccess(true);
  await reached();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await release();
  await expect(tab.getByRole("button", { name: "Ask agent" })).toBeVisible();
  await context.close();
});

test("keeps an open question while the switch still turns on", async () => {
  const { context, holdSwitchOn, show, switchAccess, tab } =
    await launchExtension();
  const { reached, release } = await holdSwitchOn("after");
  await switchAccess(true);
  await reached();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await tab.getByRole("button", { name: "Ask agent" }).click();
  const field = tab.getByRole("textbox", { name: "Ask about" });
  await field.fill("Why?");
  await release();
  await tab.waitForTimeout(1000);
  await expect(field).toHaveValue("Why?");
  await context.close();
});

test("stops on a page the user goes back to", async () => {
  const { askButton, context, show, switchAccess, tab } = await launch();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await expect(askButton).toHaveCount(1);
  await tab.evaluate(() => {
    document.body.dataset.kept = "";
  });
  await tab.goto("https://example.com/");
  await switchAccess(false);
  await tab.goBack({ waitUntil: "commit" });
  await expect(tab.locator("body")).toHaveAttribute("data-kept");
  await expect(askButton).toHaveCount(0);
  await context.close();
});

test("keeps a question in a sleeping tab when the switch goes off and on", async () => {
  const {
    askButton,
    context,
    expectTabsTold,
    field,
    holdTab,
    show,
    stopWorker,
    switchAccess,
    tab,
  } = await launch();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await askButton.click();
  await field.fill("Why?");
  const releaseTab = await holdTab();
  await switchAccess(false);
  await expectTabsTold(false);
  await switchAccess(true);
  await expectTabsTold(true);
  await stopWorker();
  await releaseTab();
  // It hears about both only now.
  await tab.waitForTimeout(1000);
  await expect(field).toHaveValue("Why?");
  await tab.keyboard.press("Escape");
  await waitForPogo(tab, "kept");
  await context.close();
});

test("stops in a sleeping tab once it wakes up with the switch off", async () => {
  const {
    askButton,
    context,
    expectTabsTold,
    holdTab,
    show,
    stopWorker,
    switchAccess,
  } = await launch();
  await show(`${FILES}#diff-0bR4`, NEWER_UNIFIED);
  await expect(askButton).toHaveCount(1);
  const releaseTab = await holdTab();
  await switchAccess(false);
  await expectTabsTold(false);
  await stopWorker();
  await releaseTab();
  await expect(askButton).toHaveCount(0);
  await context.close();
});

test("scrolls the whole box into view", async () => {
  const { askButton, context, show, tab } = await launch();
  await show(
    `${FILES}#diff-0bR5`,
    `<div style="height: 200vh"></div>${NEWER_UNIFIED}<div style="height: 200vh"></div>`
  );
  await tab
    .getByText("kept")
    .evaluate((line) => line.scrollIntoView({ block: "end" }));
  await askButton.click();
  await expect(
    tab.getByRole("button", { name: "Draft in T3 Code" })
  ).toBeInViewport({ ratio: 1 });
  await context.close();
});

test("links to the exact commit", async () => {
  // It opens eleven pages, one after the other.
  test.slow();
  const { answer, answerFile, askButton, context, field, getDraft, show, tab } =
    await launch();
  await answer(
    `${REPO}/pull/123/files`,
    buildChanges(BASE, [FIRST, SECOND, HEAD])
  );
  await answer(
    `${REPO}/pull/123/changes/${SECOND}`,
    buildChanges(BASE, [FIRST, SECOND, HEAD], {
      baseOid: FIRST,
      headOid: SECOND,
    })
  );
  const drafts = async (address: string, html: string, about: string) => {
    await show(address, html);
    await askButton.click();
    await field.fill("Why?");
    expect(
      await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))
    ).toBe(`About ${about}\n\nWhy?`);
  };
  const oldEnd = `src/before.ts, old line 4 at aaaaaaa: ${REPO}/blob/${BASE}/src/before.ts#L4`;

  for (const signedIn of [true, false]) {
    // biome-ignore lint/performance/noAwaitInLoops: one tab, one page at a time
    await answerFile(`${BASE}/src/before.ts`, OLD_CODE, { signedIn });
    await answerFile(`${HEAD}/src/after.ts`, NEW_CODE, { signedIn });
    await drafts(
      `${FILES}#diff-0bR4-R5`,
      NEWER_UNIFIED,
      `src/after.ts, lines 4-5 at ddddddd: ${REPO}/blob/${HEAD}/src/after.ts#L4-L5`
    );
    await drafts(`${FILES}#diff-0bL4`, NEWER_UNIFIED, oldEnd);
    await drafts(
      `${FILES}#diff-0bL4-R4`,
      NEWER_UNIFIED,
      `${oldEnd} to src/after.ts, line 4 at ddddddd: ${REPO}/blob/${HEAD}/src/after.ts#L4`
    );
  }

  // One commit's view compares it with the one before it.
  await answerFile(`${FIRST}/src/before.ts`, OLD_CODE);
  await answerFile(`${SECOND}/src/after.ts`, NEW_CODE);
  await drafts(
    `${REPO}/pull/123/changes/${SECOND}#diff-0bL4-R4`,
    NEWER_UNIFIED,
    `src/before.ts, old line 4 at bbbbbbb: ${REPO}/blob/${FIRST}/src/before.ts#L4 to src/after.ts, line 4 at ccccccc: ${REPO}/blob/${SECOND}/src/after.ts#L4`
  );

  // A document shows its lines only when asked for them. Signed in, only then does its page have the code.
  const guide = `${HEAD}/docs/%C3%A9t%C3%A9%20%231%3F.md`;
  for (const signedIn of [true, false]) {
    // biome-ignore lint/performance/noAwaitInLoops: one tab, one page at a time
    await answerFile(guide, NEW_CODE, { isDocument: true, signedIn });
    await answerFile(`${guide}?plain=1`, NEW_CODE, { signedIn });
    await drafts(
      `${FILES}#diff-0bR4`,
      NEWER_UNIFIED.replace("src/after.ts", "docs/été #1?.md"),
      `docs/été #1?.md, line 4 at ddddddd: ${REPO}/blob/${guide}?plain=1#L4`
    );
  }

  // The classic page names the commits itself.
  await answer(`${REPO}/pull/123/files`, null);
  const code = Array.from({ length: 13 }, (_, line) => `new ${line + 1}`);
  await answerFile(`${HEAD}/src/first.ts`, code);
  for (const commits of [
    `<details-menu src="/octo-org/hello-world/pull/123/show_toc?base_sha=${BASE}&amp;sha1=${BASE}&amp;sha2=${HEAD}"></details-menu>`,
    `<div data-url="/octo-org/hello-world/pull/123/show_partial_comparison?end_commit_oid=${HEAD}&amp;start_commit_oid=${BASE}"></div>`,
  ]) {
    // biome-ignore lint/performance/noAwaitInLoops: one tab, one page at a time
    await drafts(
      `${FILES}#diff-0aR12-R13`,
      `${commits}${CLASSIC_SPLIT}`,
      `src/first.ts, lines 12-13 at ddddddd: ${REPO}/blob/${HEAD}/src/first.ts#L12-L13`
    );
  }
  await context.close();
});

test("never names a commit where the code is not the same", async () => {
  const {
    answer,
    answerFile,
    askButton,
    card,
    context,
    field,
    getDraft,
    show,
    tab,
  } = await launch();
  await answer(
    `${REPO}/pull/123/files`,
    buildChanges(BASE, [FIRST, SECOND, HEAD])
  );
  const getAbout = async (line = "R5") => {
    await show(`${FILES}#diff-0b${line}`, NEWER_UNIFIED);
    await askButton.click();
    await field.fill("Why?");
    return getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"));
  };
  const today = `About src/after.ts, line 5: ${FILES}#diff-0bR5\n\nWhy?`;

  // Line 5 is the same by chance after a push, but the line above it is not.
  await answerFile(`${HEAD}/src/after.ts`, ["", "", "", "pushed", "kept"]);
  await answerFile(`${SECOND}/src/after.ts`, NEW_CODE);
  expect(await getAbout()).toBe(
    `About src/after.ts, line 5 at ccccccc: ${REPO}/blob/${SECOND}/src/after.ts#L5\n\nWhy?`
  );

  // A force push leaves no commit with the code on the page.
  await answerFile(`${SECOND}/src/after.ts`, null);
  await answerFile(`${FIRST}/src/after.ts`, NEW_CODE.slice(0, 4));
  expect(await getAbout()).toBe(today);

  // A line that did not change is part of the old side too.
  await answerFile(`${BASE}/src/before.ts`, ["", "", "", "removed", "other"]);
  expect(await getAbout("L4")).toBe(
    `About src/after.ts, old line 4: ${FILES}#diff-0bL4\n\nWhy?`
  );

  // Signed in, GitHub draws only the first 1000 lines of a file.
  const long = [...NEW_CODE, ...Array.from({ length: 1200 }, String)];
  await answerFile(`${HEAD}/src/after.ts`, long, { signedIn: true });
  await show(
    `${FILES}#diff-0bR1100`,
    NEWER_UNIFIED.replace("R5", "R1100")
      .replace('right" data-line-number="5"', 'right" data-line-number="1100"')
      .replace("kept", long[1099] ?? "")
  );
  await askButton.click();
  await field.fill("Why?");
  expect(await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))).toBe(
    `About src/after.ts, line 1100: ${FILES}#diff-0bR1100\n\nWhy?`
  );

  // GitHub can draw newer code in place of the lines while the box is open.
  await answerFile(`${HEAD}/src/after.ts`, NEW_CODE);
  await show(`${FILES}#diff-0bR5`, NEWER_UNIFIED);
  const found = tab.waitForResponse(`${REPO}/blob/${HEAD}/src/after.ts`);
  await askButton.click();
  await field.fill("Why?");
  await found;
  await tab.getByText("kept").evaluate((line) => {
    line.textContent = "pushed";
  });
  expect(await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))).toBe(
    today
  );

  // It can also draw a line it left out before, from an older commit than the one found.
  await answerFile(`${HEAD}/src/after.ts`, [
    "one",
    "two",
    "pushed",
    "added",
    "kept",
  ]);
  await show(`${FILES}#diff-0bR5`, NEWER_UNIFIED);
  const foundNewer = tab.waitForResponse(`${REPO}/blob/${HEAD}/src/after.ts`);
  await askButton.click();
  await field.fill("Why?");
  await foundNewer;
  await tab.getByText("kept").evaluate((code) => {
    const row = code.closest("tr");
    row?.insertAdjacentHTML(
      "beforebegin",
      row.outerHTML.replaceAll('5"', '3"').replace("kept", "three")
    );
  });
  expect(await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))).toBe(
    today
  );
  await expect(card("line 5")).not.toContainText("another version");
  await context.close();
});

test("waits a moment for the commit, and drafts nothing that is gone by then", async () => {
  const {
    answer,
    askButton,
    card,
    context,
    field,
    getDraft,
    show,
    switchAccess,
    tab,
  } = await launch();
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  await answer(`${REPO}/pull/123/files`, buildChanges(BASE, [HEAD]), {
    wait: held,
  });
  await show(`${FILES}#diff-0bR5`, NEWER_UNIFIED);
  await askButton.click();
  await field.fill("Why?");
  await tab.keyboard.press("ControlOrMeta+Enter");
  // The question is on its card while it waits.
  await card("line 5").getByRole("button", { name: "Remove question" }).click();
  await expect(card("line 5")).toHaveCount(0);
  await tab.waitForTimeout(3500);
  expect(context.pages()).toHaveLength(1);

  await tab.evaluate(() => history.replaceState(null, "", "#diff-0bR4"));
  await askButton.click();
  await field.fill("And this?");
  expect(await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))).toBe(
    `About src/after.ts, line 4: ${FILES}#diff-0bR4\n\nAnd this?`
  );

  // Turned off while a question waits.
  await show(`${FILES}#diff-0bR5`, NEWER_UNIFIED);
  await askButton.click();
  await field.fill("Too late?");
  const open = context.pages().length;
  await tab.keyboard.press("ControlOrMeta+Enter");
  await expect(card("line 5")).toBeVisible();
  await switchAccess(false);
  await expect(card("line 5")).toHaveCount(0);
  await tab.waitForTimeout(3500);
  expect(context.pages()).toHaveLength(open);
  release();
  await context.close();
});
