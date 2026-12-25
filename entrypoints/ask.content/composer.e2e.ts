import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import { FILES, HEAD, NEW_CODE, REPO } from "../../test/ask-page";
import {
  buildFilePage,
  CLASSIC_SPLIT,
  NEWER_UNIFIED,
} from "../../test/diff-page";
import { holdList, readStored, selectLine, start } from "../../test/list-page";

const LINE_11 = `src/first.ts, line 11: ${FILES}#diff-0aR11`;
const LINE_12 = `src/first.ts, line 12: ${FILES}#diff-0aR12`;

/** Writes on the page which keys GitHub gets. */
const listen = (tab: Page) =>
  tab.evaluate(() => {
    document.addEventListener(
      "keydown",
      ({ key }) => {
        document.body.dataset.heard = `${document.body.dataset.heard ?? ""}${key}`;
      },
      { capture: true }
    );
  });

/** Presses a key again and again, as the system does while it is held. */
const hold = async (tab: Page, key: string, times: number) => {
  for (let time = 0; time < times; time += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: one press after another
    await tab.keyboard.down(key);
    await tab.waitForTimeout(30);
  }
  await tab.keyboard.up(key);
};

/** Presses Enter while an input method makes a word, and right after, when only the key code tells. */
const composeEnter = async (tab: Page) => {
  const client = await tab.context().newCDPSession(tab);
  /** Without the new line, because the input method takes it. */
  const pressEnter = async (windowsVirtualKeyCode: number) => {
    const key = { code: "Enter", key: "Enter", windowsVirtualKeyCode };
    await client.send("Input.dispatchKeyEvent", { ...key, type: "rawKeyDown" });
    await client.send("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
  };
  await client.send("Input.imeSetComposition", {
    selectionEnd: 4,
    selectionStart: 4,
    text: "việt",
  });
  await pressEnter(13);
  await client.send("Input.insertText", { text: "việt" });
  await pressEnter(229);
};

test("asks with Enter, adds more in the composer and drafts with Enter", async () => {
  const {
    askButton,
    bar,
    button,
    card,
    composer,
    context,
    field,
    getDraft,
    tab,
    type,
  } = await start(
    `<div style="height: 50vh"></div>${CLASSIC_SPLIT}<div style="height: 200vh"></div>`
  );
  await listen(tab);
  await tab.evaluate(() => scrollTo(0, 100));

  // Enter alone neither adds an empty question nor starts a new line in it.
  await type("new 12", "");
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Alt+Enter");
  await expect(field).toHaveValue("");
  await tab.keyboard.type("Two?");
  await tab.keyboard.press("Shift+Enter");
  await tab.keyboard.type("Really?");
  await expect(field).toHaveValue("Two?\nReally?");
  await tab.keyboard.press("Enter");
  await expect(field).toHaveCount(0);
  await expect(composer).toBeFocused();
  await expect(card("line 12")).toHaveText("Two?\nReally?");
  expect(await tab.evaluate(() => scrollY)).toBe(100);

  // The next question comes in the order of the diff.
  await type("new 11", "One?");
  await expect(bar).toBeHidden();
  await tab.keyboard.press("Enter");
  await expect(composer).toBeFocused();
  await expect(bar.getByRole("listitem")).toHaveText([
    "line 11One?",
    "line 12Two?\nReally?",
  ]);
  await expect(bar.getByRole("status")).toHaveText("2 questions");

  await tab.keyboard.type("Keep it short.");
  await tab.keyboard.press("Shift+Enter");
  await tab.keyboard.type("s/t");
  await expect(composer).toHaveValue("Keep it short.\ns/t");
  await tab.keyboard.press("Escape");
  await expect(composer).not.toBeFocused();
  await expect(composer).toHaveValue("Keep it short.\ns/t");
  await expect(tab.locator("body")).not.toHaveAttribute("data-heard");
  await tab.keyboard.press("j");
  await expect(tab.locator("body")).toHaveAttribute("data-heard", "j");

  // From the button in a box, focus goes to the end of what is there.
  await card("line 11").getByRole("button", { name: "Edit question" }).click();
  await field.fill("One!");
  await tab.keyboard.press("Enter");
  await expect(composer).toBeFocused();
  await tab.keyboard.type("!");
  const message = `2 questions about this pull request.\n\n1. ${LINE_11}\nOne!\n\n2. ${LINE_12}\nTwo?\nReally?\n\nKeep it short.\ns/t!`;
  expect(await getDraft(() => tab.keyboard.press("Enter"))).toBe(message);

  await tab.bringToFront();
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  await expect(bar).toBeFocused();
  await button("Edit questions").click();
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue("Keep it short.\ns/t!");
  expect(await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))).toBe(
    message
  );

  // A new list starts without the old text.
  await tab.bringToFront();
  await selectLine(tab, "new 13");
  await askButton.click();
  await field.fill("Three?");
  await tab.keyboard.press("Enter");
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue("");
  await expect(bar.getByRole("listitem")).toHaveCount(1);
  await context.close();
});

test("drafts once on a second Enter, also while the question is being saved", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { bar, button, composer, context, field, tab, type } = extension;
  const threads: string[] = [];
  context.on("page", (page) => threads.push(page.url()));

  await type("new 11", "One?");
  const release = await holdList(extension);
  await tab.keyboard.press("Enter");
  await tab.waitForTimeout(120);
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Enter");
  expect(threads).toHaveLength(0);
  await release();
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  expect(await readStored(extension)).toContain('"text":"One?"');
  expect((await readStored(extension)).split('"text":')).toHaveLength(2);
  await tab.waitForTimeout(300);
  expect(threads).toHaveLength(1);

  // The same without a wait, in the composer by then.
  await tab.bringToFront();
  await button("Done").click();
  await type("new 12", "Two?");
  await tab.keyboard.press("Enter", { delay: 40 });
  await tab.waitForTimeout(80);
  await tab.keyboard.press("Enter");
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  await tab.waitForTimeout(300);
  expect(threads).toHaveLength(2);

  // Two clicks on the button are not two Enters.
  await tab.bringToFront();
  await type("new 13", "Three?");
  await button("Add").dblclick();
  await expect(composer).toBeVisible();

  // What is typed meanwhile is for the composer.
  await type("new 11", "Four?");
  const releaseAgain = await holdList(extension);
  await tab.keyboard.press("Enter");
  await tab.keyboard.type(" Be short");
  await releaseAgain();
  await expect(field).toHaveCount(0);
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue(" Be short");
  await tab.keyboard.type(".");
  await expect(composer).toHaveValue(" Be short.");
  await expect(bar.getByRole("listitem")).toHaveText([
    "line 11Four?",
    "line 13Three?",
  ]);
  expect(threads).toHaveLength(2);
  await context.close();
});

test("drafts the next question too when the one before is still being saved", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { composer, context, getDraft, tab, type } = extension;
  await type("new 11", "One?");
  const release = await holdList(extension);
  // The second Enter would draft, but the user goes on to another question.
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Enter");
  await type("new 12", "Two?");
  await tab.keyboard.press("Enter");
  await release();
  await expect(composer).toBeFocused();
  expect(context.pages()).toHaveLength(1);
  expect(await getDraft(() => tab.keyboard.press("Enter"))).toBe(
    `2 questions about this pull request.\n\n1. ${LINE_11}\nOne?\n\n2. ${LINE_12}\nTwo?`
  );
  await context.close();
});

test("does not draft a question the user takes back while it is being saved", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { askButton, bar, button, composer, context, field, tab, type } =
    extension;
  await type("new 11", "One?");
  const releaseNew = await holdList(extension);
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Enter");
  await button("Cancel").click();
  await releaseNew();
  await expect(composer).toBeVisible();
  await tab.waitForTimeout(300);
  expect(context.pages()).toHaveLength(1);

  await bar.getByRole("button", { name: "Edit question" }).click();
  await field.fill("Won?");
  const releaseEdit = await holdList(extension);
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Enter");
  await button("Cancel").click();
  await releaseEdit();
  await expect(bar.getByRole("listitem")).toHaveText(["line 11Won?"]);
  await tab.waitForTimeout(300);
  expect(context.pages()).toHaveLength(1);

  await bar.getByRole("button", { name: "Edit question" }).click();
  await field.fill("One?");
  const releaseEscape = await holdList(extension);
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Escape");
  await releaseEscape();
  await expect(bar.getByRole("listitem")).toHaveText(["line 11One?"]);
  await tab.waitForTimeout(300);
  expect(context.pages()).toHaveLength(1);

  // A correction comes too late for the list, so it waits in the box.
  await type("new 12", "Tow?");
  const releaseTypo = await holdList(extension);
  await tab.keyboard.press("Enter");
  await field.fill("Two?");
  await tab.keyboard.press("Enter");
  await releaseTypo();
  await expect(composer).toBeFocused();
  await tab.waitForTimeout(300);
  expect(context.pages()).toHaveLength(1);
  await selectLine(tab, "new 13");
  await askButton.click();
  await expect(field).toHaveValue("Two?");
  await context.close();
});

test("removes one question with a double click", async () => {
  const { add, bar, card, composer, context, tab, type } =
    await start(CLASSIC_SPLIT);
  // As wide as they can be, so the second one takes the exact place of the first.
  await add("new 11", "One? ".repeat(20), "line 11");
  await add("new 12", "Two? ".repeat(20), "line 12");
  const remove = bar.getByRole("button", { name: "Remove question" });
  await remove.first().click();
  await expect(remove).toHaveCount(1);
  await tab.mouse.down({ clickCount: 2 });
  await tab.mouse.up({ clickCount: 2 });
  await expect(composer).toBeFocused();
  await tab.waitForTimeout(300);
  await expect(remove).toHaveCount(1);

  // The cards of questions about one line are stacked, so the next one moves up. As wide, its button is there too.
  await type("new 12", "Two? ".repeat(20));
  await tab.keyboard.press("Enter");
  await expect(remove).toHaveCount(2);
  await card("line 12").first().getByRole("button", { name: "Remove" }).click();
  await expect(remove).toHaveCount(1);
  await tab.mouse.down({ clickCount: 2 });
  await tab.mouse.up({ clickCount: 2 });
  await expect(composer).toBeFocused();
  await tab.waitForTimeout(300);
  await expect(remove).toHaveCount(1);
  await context.close();
});

test("presses nothing else with the second click of two", async () => {
  const { add, bar, button, composer, context, field, getDraft, tab } =
    await start(CLASSIC_SPLIT);
  const chips = bar.getByRole("listitem");
  await add("new 11", "One?", "line 11");
  await add("new 12", "Two? ".repeat(20), "line 12");
  // The wider chip is under the pointer once the first one is gone.
  await bar.getByRole("button", { name: "Remove question" }).first().click();
  await expect(chips).toHaveCount(1);
  await tab.mouse.down({ clickCount: 2 });
  await tab.mouse.up({ clickCount: 2 });
  await tab.waitForTimeout(300);
  await expect(field).toHaveCount(0);
  await expect(composer).toBeFocused();

  // Without the composer, GitHub's code is under the pointer.
  await bar.getByRole("button", { name: "Edit question" }).click();
  await expect(field).toBeFocused();
  await tab.getByText("new 13").hover();
  await tab.mouse.down({ clickCount: 2 });
  await tab.mouse.up({ clickCount: 2 });
  await tab.waitForTimeout(300);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Two? ".repeat(20).trim());
  await tab.keyboard.press("Escape");
  await expect(composer).toBeFocused();

  // Done takes the place of the button that drafts.
  await getDraft(() => button("Draft in T3 Code").click());
  await tab.bringToFront();
  await button("Done").hover();
  await tab.mouse.down({ clickCount: 2 });
  await tab.mouse.up({ clickCount: 2 });
  await tab.waitForTimeout(300);
  await button("Edit questions").click();
  await expect(chips).toHaveCount(1);
  await context.close();
});

test("opens a question over the page when its file is collapsed", async () => {
  const { add, bar, composer, context, field, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  // As GitHub does for a file marked as viewed.
  await tab
    .locator("table")
    .first()
    .evaluate((table) => table.setAttribute("hidden", ""));
  await bar.getByRole("button", { name: "Edit question" }).click();
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(tab.locator("pogo-ask").getByRole("status")).toHaveText(
    "src/first.ts, line 11"
  );
  await field.fill("One!");
  await tab.keyboard.press("Enter");
  await expect(composer).toBeFocused();
  await expect(bar.getByRole("listitem")).toHaveText(["line 11One!"]);
  await context.close();
});

test("drafts what is typed while the draft starts", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { add, context, getDraft, tab } = extension;
  await add("new 11", "One?", "line 11");
  await tab.keyboard.type("Be");
  const release = await holdList(extension);
  expect(
    await getDraft(async () => {
      await tab.keyboard.press("Enter");
      await tab.waitForTimeout(100);
      await tab.keyboard.type(" short.");
      await release();
    })
  ).toBe(`About ${LINE_11}\n\nOne?\n\nBe short.`);
  await context.close();
});

test("takes the focus after a click in the box while the question is being saved", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { bar, button, composer, context, field, tab, type } = extension;
  await type("new 11", "One?");
  const release = await holdList(extension);
  await button("Add").dblclick();
  await release();
  await expect(composer).toBeFocused();

  await type("new 12", "Two?");
  const releaseSecond = await holdList(extension);
  await tab.keyboard.press("Enter");
  await field.click();
  await releaseSecond();
  await expect(bar.getByRole("listitem")).toHaveCount(2);
  await expect(composer).toBeFocused();
  await context.close();
});

test("leaves the focus where the user went while the question is being saved", async () => {
  const extension = await start(`<button>Review</button>${CLASSIC_SPLIT}`);
  const { bar, button, context, tab, type } = extension;
  await type("new 11", "One?");
  const release = await holdList(extension);
  await tab.keyboard.press("Enter");
  await tab.keyboard.press("Shift+Tab");
  await expect(button("Review")).toBeFocused();
  await release();
  await expect(bar).toBeVisible();
  await expect(button("Review")).toBeFocused();
  await context.close();
});

test("takes the focus from the bar's buttons while the list is slow to change", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { add, bar, button, composer, context, getDraft, tab } = extension;
  await add("new 11", "One?", "line 11");
  await add("new 12", "Two?", "line 12");
  await listen(tab);
  const release = await holdList(extension);
  await tab.keyboard.press("Backspace");
  await tab.keyboard.press("Delete");
  await tab.keyboard.type("jk");
  await expect(composer).toHaveValue("jk");
  await expect(tab.locator("body")).not.toHaveAttribute("data-heard");
  await release();
  await expect(bar.getByRole("listitem")).toHaveText(["line 11One?"]);
  await expect(composer).toBeFocused();

  // A quick third press is on the question that is about to go.
  await composer.fill("");
  await add("new 12", "Two?", "line 12");
  const releaseThird = await holdList(extension);
  await tab.keyboard.press("Backspace");
  await tab.keyboard.press("Backspace");
  await tab.keyboard.press("Backspace");
  await expect(composer).not.toBeFocused();
  await releaseThird();
  await expect(bar.getByRole("listitem")).toHaveText(["line 11One?"]);
  await expect(composer).toBeFocused();

  // The composer is not there yet.
  await getDraft(() => tab.keyboard.press("Enter"));
  await tab.bringToFront();
  const releaseEdit = await holdList(extension);
  await button("Edit questions").press("Enter");
  await tab.keyboard.press("j");
  await releaseEdit();
  await expect(composer).toBeFocused();

  // After Escape the user is back on the page.
  await getDraft(() => tab.keyboard.press("Enter"));
  await tab.bringToFront();
  const releaseLast = await holdList(extension);
  await button("Edit questions").press("Enter");
  await tab.keyboard.press("Escape");
  await releaseLast();
  await expect(composer).toBeVisible();
  await expect(composer).not.toBeFocused();
  await context.close();
});

test("keeps the focus in an open box when a question is removed", async () => {
  const { add, bar, button, card, context, field, tab, type } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  await add("new 12", "Two?", "line 12");
  await type("other new", "Three");
  await listen(tab);
  await card("line 11").getByRole("button", { name: "Remove" }).click();
  await expect(card("line 11")).toHaveCount(0);
  await expect(field).toBeFocused();
  await tab.keyboard.type("?");
  await expect(field).toHaveValue("Three?");
  await expect(tab.locator("body")).not.toHaveAttribute("data-heard");
  // As without that, the page gets the focus.
  await button("Cancel").click();
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("textbox")).not.toBeFocused();
  await context.close();
});

test("does not draft while Enter is held", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { composer, context, tab, type } = extension;
  await type("new 11", "One?");
  // From before the question is saved until well after.
  const release = await holdList(extension);
  await Promise.all([
    hold(tab, "Enter", 40),
    tab.waitForTimeout(400).then(release),
  ]);
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue("");
  expect(context.pages()).toHaveLength(1);
  await context.close();
});

test("neither adds nor drafts with the Enter of an input method", async () => {
  const { composer, context, field, tab, type } = await start(CLASSIC_SPLIT);
  await type("new 11", "Why ");
  await field.press("End");
  await composeEnter(tab);
  await expect(field).toHaveValue("Why việt");
  await tab.waitForTimeout(300);
  await expect(field).toBeFocused();
  await tab.keyboard.press("Enter");

  await expect(composer).toBeFocused();
  await composeEnter(tab);
  await expect(composer).toHaveValue("việt");
  await tab.waitForTimeout(300);
  await expect(composer).toBeFocused();
  expect(context.pages()).toHaveLength(1);
  await context.close();
});

test("edits and removes questions from the composer", async () => {
  const { add, bar, button, card, composer, context, field, getDraft, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  await add("new 12", "Two?", "line 12");
  await add("other new", "Three?", "line 1");
  const chips = bar.getByRole("listitem");
  const last = bar.getByRole("button", { name: "Edit question about line 1:" });

  // Held to empty the field, Backspace stops there.
  await tab.keyboard.type("ab");
  await hold(tab, "Backspace", 8);
  await expect(composer).toHaveValue("");
  await expect(composer).toBeFocused();
  await expect(chips).toHaveCount(3);
  // The first press only goes to the last question.
  await tab.keyboard.press("Backspace");
  await expect(last).toBeFocused();
  await expect(chips).toHaveCount(3);
  await tab.keyboard.press("Backspace");
  await expect(chips).toHaveCount(2);
  await expect(card("line 1")).toHaveCount(0);
  await expect(composer).toBeFocused();
  await bar
    .getByRole("button", { name: "Remove question about line 12" })
    .click();
  await expect(chips).toHaveText(["line 11One?"]);
  await expect(composer).toBeFocused();

  // A question opens under its lines.
  await add("other new", "Three?", "line 1");
  await last.click();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Three?");
  await expect(bar).toBeHidden();
  await expect(tab.locator("tr pogo-ask")).toHaveCount(1);
  await tab.keyboard.press("Escape");
  await expect(composer).toBeFocused();

  // Without its file on the page, it opens in place of the composer.
  await tab.evaluate(() =>
    document.querySelector("td[id^='diff-0b']")?.closest("table")?.remove()
  );
  await expect(card("line 1")).toHaveCount(0);
  await last.click();
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  await expect(tab.locator("pogo-ask").getByRole("status")).toHaveText(
    "src/second.ts, line 1"
  );
  await field.fill("Three!");
  // The composer comes back under the pointer, and the second click is not for its button.
  await button("Save").click();
  await expect(composer).toBeFocused();
  await tab.mouse.down({ clickCount: 2 });
  await tab.mouse.up({ clickCount: 2 });
  await tab.waitForTimeout(300);
  expect(context.pages()).toHaveLength(1);
  await expect(composer).toBeFocused();
  await expect(chips).toHaveText(["line 11One?", "line 1Three!"]);
  await expect(tab.locator("pogo-ask")).toHaveCount(0);

  // The last question leaves the text, which waits for the next one.
  await tab.keyboard.type("Be short.");
  const remove = bar.getByRole("button", { name: "Remove question" });
  // The key that removes a question changes nothing in the text, which gets the focus.
  await tab.keyboard.press("Shift+Tab");
  await hold(tab, "Backspace", 8);
  await expect(remove).toHaveCount(1);
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue("Be short.");
  await remove.press("Enter");
  await expect(chips).toHaveCount(0);
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue("Be short.");
  await expect(bar.getByRole("status")).toHaveText(
    "Ask about some lines to draft this"
  );
  await expect(bar.getByRole("button")).toBeDisabled();
  await tab.keyboard.press("Enter");
  // It can be written anew, and goes once the user leaves it empty.
  await listen(tab);
  await composer.selectText();
  await tab.keyboard.press("Backspace");
  await tab.keyboard.type("t");
  await expect(composer).toHaveValue("t");
  await expect(tab.locator("body")).not.toHaveAttribute("data-heard");
  await tab.keyboard.press("Backspace");
  await tab.keyboard.press("Escape");
  await expect(bar).toBeHidden();
  await add("new 12", "Two?", "line 12");
  await tab.keyboard.type("Be short.");
  await remove.click();
  await tab.reload();
  await expect(composer).toHaveValue("Be short.");
  await add("new 11", "Again?", "line 11");
  expect(await getDraft(() => tab.keyboard.press("Enter"))).toBe(
    `About ${LINE_11}\n\nAgain?\n\nBe short.`
  );
  await context.close();
});

test("keeps the box of a question in view while its code is read again", async () => {
  const {
    add,
    answer,
    answerCommits,
    bar,
    card,
    context,
    field,
    tab,
    waitForExact,
  } = await start(
    `<div style="height: 250vh"></div>${NEWER_UNIFIED}<div style="height: 200vh"></div>`
  );
  await answerCommits();
  await add("added", "One?", "line 4");
  await waitForExact(1);
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const file = `${REPO}/blob/${HEAD}/src/after.ts`;
  await answer(file, buildFilePage(NEW_CODE), { wait: held });
  await tab.reload();
  await tab.evaluate(() => scrollTo(0, 0));
  await bar.getByRole("button", { name: "Edit question" }).click();
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  const read = tab.waitForResponse(file);
  release();
  await read;
  await tab.waitForTimeout(300);
  await expect(field).toBeInViewport({ ratio: 1 });
  await tab.keyboard.press("Enter");
  await expect(card("line 4")).toHaveCount(1);
  await context.close();
});

test("keeps the text over a new page, a reload and an old list, and writes it rarely", async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { add, bar, card, composer, context, show, tab, worker } = extension;
  await add("new 11", "One?", "line 11");
  await worker.evaluate(`{
    globalThis.writes = 0;
    chrome.storage.local.onChanged.addListener(() => { globalThis.writes += 1; });
  }`);
  await tab.keyboard.type("A text of many keys", { delay: 20 });
  await expect.poll(() => readStored(extension)).toContain("many keys");
  expect(await worker.evaluate("globalThis.writes")).toBe(1);

  // GitHub opens its other pages without a load.
  await tab.keyboard.type("!");
  await tab.evaluate(() =>
    history.pushState(null, "", "/octo-org/hello-world/pull/123")
  );
  await expect(composer).toHaveCount(0);
  await tab.evaluate(() => history.back());
  await expect(composer).toHaveValue("A text of many keys!");
  await expect(composer).not.toBeFocused();

  // Right after the last key.
  await composer.press("End");
  await tab.keyboard.type("?");
  await tab.reload();
  await expect(composer).toHaveValue("A text of many keys!?");
  await expect(card("line 11")).toBeVisible();
  await expect(composer).not.toBeFocused();

  // Another pull request has none of it.
  await show(FILES.replace("123", "124"), CLASSIC_SPLIT);
  await expect(tab.getByText("new 11")).toBeVisible();
  await expect(composer).toHaveCount(0);

  // As 0.4.1 left it.
  await worker.evaluate(`chrome.storage.local.set({
    questions: {
      "${REPO}/pull/123": {
        isDrafted: false,
        questions: [{
          about: { file: "src/first.ts", lines: "line 12", link: "${FILES}#diff-0aR12" },
          id: "old",
          position: 12,
          text: "Old?",
        }],
      },
    },
  })`);
  await show(FILES, CLASSIC_SPLIT);
  await expect(bar.getByRole("listitem")).toHaveText(["line 12Old?"]);
  await expect(composer).toHaveValue("");
  await context.close();
});

test("shares the text between two tabs, and moves the focus in neither", async () => {
  const { add, bar, button, composer, context, getDraft, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  const other = await context.newPage();
  await other.goto(FILES);
  const otherField = other.getByRole("textbox", { name: "Add more" });
  await expect(otherField).toBeVisible();
  await expect(otherField).not.toBeFocused();

  // The other tab adds a question while this one has text that is not saved.
  await selectLine(other, "new 12");
  await other.getByRole("button", { name: "Ask agent" }).click();
  await other.keyboard.type("Two?");
  await Promise.all([
    composer.pressSequentially("From here"),
    other.keyboard.press("Enter"),
  ]);
  await expect(composer).toHaveValue("From here");
  await expect(otherField).toHaveValue("From here");
  for (const page of [tab, other]) {
    // biome-ignore lint/performance/noAwaitInLoops: one tab after another
    await expect(
      page.locator("pogo-questions").getByRole("listitem")
    ).toHaveText(["line 11One?", "line 12Two?"]);
  }

  // It drafts while the user types here. No key goes to GitHub.
  await tab.bringToFront();
  await listen(tab);
  await composer.focus();
  await getDraft(() =>
    other
      .locator("pogo-questions")
      .getByRole("button", { name: "Draft 2 in T3 Code" })
      .click()
  );
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  await tab.keyboard.type("more");
  await expect(tab.locator("body")).not.toHaveAttribute("data-heard");

  // Where the user was on the page, the other tab does not take the focus.
  await tab.getByText("Description").click();
  await other
    .locator("pogo-questions")
    .getByRole("button", { name: "Edit questions" })
    .click();
  await expect(composer).toBeVisible();
  await expect(composer).not.toBeFocused();
  await expect(button("Draft 2 in T3 Code")).toBeVisible();
  await context.close();
});

test("counts the text in what one draft can hold", async () => {
  const {
    add,
    askButton,
    bar,
    button,
    composer,
    context,
    field,
    getDraft,
    tab,
  } = await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  await composer.fill(
    "y".repeat(Number(await composer.getAttribute("maxlength")))
  );
  await expect(bar.getByRole("status")).toHaveText("This draft is full");
  await expect(button("Draft in T3 Code")).toBeEnabled();
  await selectLine(tab, "new 13");
  await askButton.click();
  await expect(field).toHaveAttribute("placeholder", "This draft is full");
  await expect(button("Add")).toBeDisabled();
  expect(
    await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))
  ).toHaveLength(8000);

  // Without a question there is nothing to draft either.
  await tab.bringToFront();
  await button("Edit questions").click();
  await bar.getByRole("button", { name: "Remove question" }).click();
  await selectLine(tab, "new 13");
  await askButton.click();
  await expect(field).toHaveAttribute(
    "placeholder",
    "No room for a question. Cancel, then shorten your text."
  );
  await expect(
    tab.getByRole("button", { name: "Draft in T3 Code" })
  ).toBeDisabled();
  await tab.keyboard.press("ControlOrMeta+Enter");
  await expect(field).toBeVisible();
  await button("Cancel").click();
  await composer.fill("Fine");
  await add("new 13", "Two?", "line 13");
  await context.close();
});

/** Writes 5000 characters under a question while another tab adds one as long. */
const fillTwice = async () => {
  const extension = await start(CLASSIC_SPLIT);
  const { add, bar, composer, context, tab } = extension;
  await add("new 11", "One?", "line 11");
  const other = await context.newPage();
  await other.goto(FILES);
  await selectLine(other, "new 12");
  await other.getByRole("button", { name: "Ask agent" }).click();
  await other
    .getByRole("textbox", { name: "Ask about" })
    .fill("y".repeat(5000));
  const release = await holdList(extension);
  await other.keyboard.press("Enter");
  await tab.bringToFront();
  await composer.fill("z".repeat(5000));
  await release();
  await expect(bar.getByRole("listitem")).toHaveCount(2);
  return { ...extension, other };
};

test("says so when another tab took the room for the text", async () => {
  const { bar, button, composer, context } = await fillTwice();
  await expect(bar.getByRole("status")).toHaveText(
    "Not saved, too long for one draft. Shorten it or remove a question."
  );
  await expect(button("Draft 2 in T3 Code")).toBeDisabled();
  await composer.press("Enter");
  await expect(composer).toHaveValue("z".repeat(5000));
  expect(context.pages()).toHaveLength(2);
  await composer.fill("Fine");
  await expect(button("Draft 2 in T3 Code")).toBeEnabled();
  await context.close();
});

test("gives the text that never fit back after Done", async () => {
  const { bar, button, composer, context, getDraft, other, tab } =
    await fillTwice();
  await getDraft(() =>
    other
      .locator("pogo-questions")
      .getByRole("button", { name: "Draft 2 in T3 Code" })
      .click()
  );
  await tab.bringToFront();
  await expect(bar).toContainText("Not in the draft: zz");
  await button("Done").click();
  await expect(bar.getByRole("listitem")).toHaveCount(0);
  await expect(composer).toHaveValue("z".repeat(5000));
  await tab.reload();
  await expect(composer).toHaveValue("z".repeat(5000));
  await composer.fill("");
  await tab.getByText("Description").click();
  await expect(composer).toHaveCount(0);
  await context.close();
});

test("starts a new list with the text that never fit", async () => {
  const { bar, composer, context, getDraft, other, tab, type } =
    await fillTwice();
  await getDraft(() =>
    other
      .locator("pogo-questions")
      .getByRole("button", { name: "Draft 2 in T3 Code" })
      .click()
  );
  await tab.bringToFront();
  await type("other new", "Next?");
  await tab.keyboard.press("Enter");
  await expect(bar.getByRole("listitem")).toHaveCount(1);
  await expect(composer).toBeFocused();
  await expect(composer).toHaveValue("z".repeat(5000));
  expect(await getDraft(() => tab.keyboard.press("Enter"))).toContain(
    `Next?\n\n${"z".repeat(5000)}`
  );
  await context.close();
});
