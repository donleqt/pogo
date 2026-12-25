import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";
import {
  BASE,
  FILES,
  HEAD,
  launch,
  NEW_CODE,
  OLD_CODE,
  REPO,
} from "../../test/ask-page";
import {
  buildChanges,
  buildFilePage,
  CLASSIC_SPLIT,
  NEWER_SPLIT,
  NEWER_UNIFIED,
  signOut,
} from "../../test/diff-page";

const OLD_LINE = `src/before.ts, old line 4 at aaaaaaa: ${REPO}/blob/${BASE}/src/before.ts#L4`;
const ADD = /^Add to list/u;
const DRAFT = /^Draft in T3 Code/u;
const DRAFT_TWO = /^Draft 2 in T3 Code/u;
const DRAFT_THREE = /^Draft 3 in T3 Code/u;
const SAVE = /^Save/u;
const LAST_LINE = `src/after.ts, line 5 at ddddddd: ${REPO}/blob/${HEAD}/src/after.ts#L5`;

const selectLine = async (tab: Page, line: string) => {
  // A click on selected text does not select it again.
  await tab.getByText("Description").click();
  await tab.getByText(line, { exact: true }).click({ clickCount: 3 });
};

/** Starts on a page, with ways to ask about its lines. */
const start = async (html: string, options?: Parameters<typeof launch>[0]) => {
  const extension = await launch(options);
  const { answer, answerFile, askButton, card, field, show, tab } = extension;
  await show(FILES, html);
  /** Opens the box for a line and types, without sending it. */
  const type = async (line: string, text: string) => {
    await selectLine(tab, line);
    await askButton.click();
    await field.fill(text);
  };
  return {
    ...extension,
    /** Lets GitHub name the commits, and show the code the newer page has. */
    answerCommits: async () => {
      await answer(`${REPO}/pull/123/files`, buildChanges(BASE, [HEAD]));
      await answerFile(`${BASE}/src/before.ts`, OLD_CODE);
      await answerFile(`${HEAD}/src/after.ts`, NEW_CODE);
    },
    button: (name: string) => tab.getByRole("button", { exact: true, name }),
    type,
    /** Waits until the browser keeps this many exact links. */
    waitForExact: (count: number) =>
      expect
        .poll(
          async () =>
            (await readStored(extension)).split('"exact":[').length - 1
        )
        .toBe(count),
    /** Puts a question on the list. */
    add: async (line: string, text: string, lines: string) => {
      await type(line, text);
      await tab.keyboard.press("Alt+Enter");
      await expect(card(lines)).toBeFocused();
    },
  };
};

/** Everything the browser keeps, on disk and until it closes. */
const readStored = async ({
  worker,
}: Pick<Awaited<ReturnType<typeof launch>>, "worker">) =>
  JSON.stringify(
    await worker.evaluate(
      "Promise.all([chrome.storage.local.get(), chrome.storage.session.get()])"
    )
  );

/** Keeps the list from changing until the returned function is called. */
const holdList = async ({
  worker,
}: Pick<Awaited<ReturnType<typeof launch>>, "worker">) => {
  await worker.evaluate(
    `new Promise((held) => {
      navigator.locks.request("questions", () => {
        held();
        return new Promise((release) => { globalThis.release = release; });
      });
    })`
  );
  return () => worker.evaluate("globalThis.release()");
};

/** Reads what is in the rows of a page, with a card by its label. */
const readRows = (tab: Page) =>
  tab
    .locator("tr")
    .evaluateAll((rows) =>
      rows.map(
        (row) =>
          row
            .querySelector("pogo-questions")
            ?.shadowRoot?.querySelector("[role=group]")?.ariaLabel ??
          row.textContent?.trim().replaceAll(/\s+/gu, " ")
      )
    );

test("collects questions over two files and drafts them in the order of the diff", async () => {
  const {
    add,
    bar,
    button,
    card,
    context,
    field,
    getDraft,
    tab,
    type,
    worker,
  } = await start(CLASSIC_SPLIT);
  await tab.evaluate(() => {
    // GitHub listens for its keys below the window.
    document.addEventListener(
      "keydown",
      () => {
        document.body.dataset.heard = "";
      },
      { capture: true }
    );
  });
  await type("other new", "Why here?");
  await expect(tab.locator("pogo-ask").getByRole("button")).toHaveText([
    "Cancel",
    ADD,
    DRAFT,
  ]);
  await expect(bar).toBeHidden();
  await tab.keyboard.press("Alt+Enter");
  await expect(field).toHaveCount(0);
  await expect(card("line 1")).toBeFocused();
  await expect(card("line 1")).toHaveText("Why here?");
  await expect(bar.getByRole("status")).toHaveText("1 question");
  await expect(button("Draft in T3 Code")).toBeVisible();

  await add("new 13", "Second?", "line 13");
  await expect(bar.getByRole("status")).toHaveText("2 questions");
  await expect(button("Draft 2 in T3 Code")).toBeVisible();
  expect(await readRows(tab)).toEqual([
    "old 1 new 11",
    "old 2 new 12",
    "old 3 new 13",
    "Question about line 13",
    "other old other new",
    "Question about line 1",
  ]);
  await expect(tab.locator("[data-pogo-asked]")).toHaveText([
    "new 13",
    "other new",
  ]);

  await type("old 2", "First?\nReally?");
  await expect(bar).toBeHidden();
  await expect(tab.locator("pogo-ask").getByRole("button").last()).toHaveText(
    DRAFT_THREE
  );
  expect(
    await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))
  ).toBe(`3 questions about this pull request.

1. src/first.ts, old line 2: ${FILES}#diff-0aL2
First?
Really?

2. src/first.ts, line 13: ${FILES}#diff-0aR13
Second?

3. src/second.ts, line 1: ${FILES}#diff-0bR1
Why here?`);
  await expect(tab.locator("body")).not.toHaveAttribute("data-heard");
  // It keeps no code.
  expect(await readStored({ worker })).not.toContain("new 13");

  // The questions stay to look back at, without their buttons.
  await tab.bringToFront();
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  await expect(card("line 13")).toBeVisible();
  await expect(button("Edit question")).toHaveCount(0);
  await expect(button("Remove question")).toHaveCount(0);
  expect(await getDraft(() => button("Open thread").click())).toBeNull();
  await tab.bringToFront();
  await button("Edit questions").click();
  await expect(button("Edit question")).toHaveCount(3);
  await getDraft(() => button("Draft 3 in T3 Code").click());
  await tab.bringToFront();

  // The next question starts a new list.
  await add("new 11", "Next?", "line 11");
  await expect(tab.getByRole("group")).toHaveCount(1);
  expect(await getDraft(() => button("Draft in T3 Code").click())).toBe(
    `About src/first.ts, line 11: ${FILES}#diff-0aR11\n\nNext?`
  );
  await tab.bringToFront();
  await button("Done").click();
  await expect(tab.getByRole("group")).toHaveCount(0);
  await expect(bar).toBeHidden();
  await expect(tab.locator("[data-pogo-asked]")).toHaveCount(0);
  expect(await readStored({ worker })).not.toContain("hello-world");
  await context.close();
});

test("changes and removes listed questions with the keyboard, and loses no text", async () => {
  const { add, askButton, bar, button, card, context, field, getDraft, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  await add("new 13", "Three?", "line 13");
  const first = card("line 11");
  const last = card("line 13");
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      // biome-ignore lint/performance/noAwaitInLoops: one key after another
      await tab.keyboard.press(key);
    }
  };

  // From the card, Tab goes to its buttons.
  await first.focus();
  await press("Tab", "Enter");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("One?");
  await expect(first).toHaveCount(0);
  await expect(bar).toBeHidden();
  await expect(tab.locator("pogo-ask").getByRole("button")).toHaveText([
    "Cancel",
    SAVE,
    DRAFT_TWO,
  ]);
  await tab.keyboard.type(" Now?");
  await press("Alt+Enter");
  await expect(first).toBeFocused();
  await expect(first).toHaveText("One? Now?");

  // Cancel drops the change. Escape keeps it, but an empty question keeps the old text.
  await press("Tab", "Enter");
  await field.fill("Other");
  await button("Cancel").click();
  await expect(first).toBeFocused();
  await expect(first).toHaveText("One? Now?");
  await press("Tab", "Enter");
  await field.fill("");
  await press("Escape");
  await expect(first).toBeFocused();
  await expect(first).toHaveText("One? Now?");
  await press("Tab", "Enter");
  await field.fill("Mine?");
  await press("Escape");
  await expect(first).toHaveText("Mine?");

  // A half-written question waits while a listed one is changed.
  await selectLine(tab, "old 2");
  await askButton.click();
  await field.fill("Half");
  await last.getByRole("button", { name: "Edit question" }).click();
  await expect(field).toHaveValue("Three?");
  await field.fill("Three!");
  await first.getByRole("button", { name: "Edit question" }).click();
  await expect(last).toHaveText("Three!");
  await expect(field).toHaveValue("Mine?");
  await press("Alt+Enter");
  await expect(field).toHaveValue("Half");
  await expect(field).toHaveAttribute("placeholder", "Ask about old line 2");
  await field.focus();
  await press("Escape");
  await expect(bar.getByRole("status")).toHaveText("2 questions");

  // Drafts from the box of a listed question, with its new text.
  await first.getByRole("button", { name: "Edit question" }).click();
  await field.fill("Again?");
  expect(
    await getDraft(() => press("ControlOrMeta+Enter"))
  ).toBe(`2 questions about this pull request.

1. src/first.ts, line 11: ${FILES}#diff-0aR11
Again?

2. src/first.ts, line 13: ${FILES}#diff-0aR13
Three!`);
  await tab.bringToFront();
  await button("Edit questions").click();
  await expect(button("Draft 2 in T3 Code")).toBeVisible();
  await expect(bar).toBeFocused();

  await first.focus();
  await press("Tab", "Tab", "Enter");
  await expect(first).toHaveCount(0);
  await expect(last).toBeFocused();
  await press("Tab", "Tab", "Enter");
  await expect(last).toHaveCount(0);
  await expect(bar).toBeHidden();
  await selectLine(tab, "old 2");
  await askButton.click();
  await expect(field).toHaveValue("Half");
  await context.close();
});

test("keeps each pull request's list until it is done", async () => {
  const {
    add,
    answerCommits,
    bar,
    button,
    card,
    context,
    getDraft,
    show,
    stopWorker,
    tab,
    type,
    waitForExact,
  } = await start(signOut(NEWER_UNIFIED));
  // GitHub does not answer yet, so this one has no commit.
  await add("added", "Why add?", "line 4");
  await answerCommits();
  await add("removed", "Why remove?", "old line 4");
  await add("kept", "Why keep?", "line 5");
  await waitForExact(2);

  await stopWorker();
  await tab.reload();
  await expect(bar.getByRole("status")).toHaveText("3 questions");
  // Read again, it is the same code. Without a commit nobody can tell.
  await expect(card("line 4")).toHaveText("Asked about line 4Why add?");
  await expect(card("line 5")).toHaveText("Why keep?");
  await expect(card("old line 4")).toHaveText("Why remove?");
  await expect(card("line 4").getByRole("link")).toHaveCount(0);
  expect(await readRows(tab)).toEqual([
    "Question about line 4",
    "@@ -4,2 +4,2 @@",
    "4-removed",
    "Question about old line 4",
    "4+added",
    "55kept",
    "Question about line 5",
  ]);

  // Another page of the pull request has no bar, and another pull request has a list of its own.
  await tab.evaluate(() =>
    history.pushState(null, "", "/octo-org/hello-world/pull/123")
  );
  await expect(bar).toBeHidden();
  await tab.evaluate(() => history.back());
  await expect(bar).toBeVisible();
  const other = FILES.replace("123", "124");
  await show(other, NEWER_UNIFIED);
  await expect(tab.getByText("kept")).toBeVisible();
  await expect(tab.getByRole("group")).toHaveCount(0);
  await add("kept", "Other?", "line 5");
  await expect(bar.getByRole("status")).toHaveText("1 question");

  await show(FILES, signOut(NEWER_UNIFIED));
  await expect(bar.getByRole("status")).toHaveText("3 questions");
  await type("added", "More?");
  expect(await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))).toBe(
    `4 questions about this pull request.

1. ${OLD_LINE}
Why remove?

2. src/after.ts, line 4: ${FILES}#diff-0bR4
Why add?

3. src/after.ts, line 4 at ddddddd: ${REPO}/blob/${HEAD}/src/after.ts#L4
More?

4. ${LAST_LINE}
Why keep?`
  );
  await tab.bringToFront();
  await button("Done").click();
  await show(other, NEWER_UNIFIED);
  await expect(bar.getByRole("status")).toHaveText("1 question");
  await context.close();
});

for (const [name, html, last, code] of [
  ["signed out", signOut(NEWER_UNIFIED), "kept", NEW_CODE],
  ["signed in", NEWER_SPLIT, "new", NEW_CODE.with(4, "new")],
] as const) {
  test(`moves only a question whose code a push changed, ${name}`, async () => {
    const {
      add,
      answerCommits,
      answerFile,
      button,
      card,
      context,
      getDraft,
      show,
      tab,
      waitForExact,
    } = await start(html);
    await answerCommits();
    await answerFile(`${HEAD}/src/after.ts`, code);
    await add("removed", "Why remove?", "old line 4");
    await add(last, "Why this?", "line 5");
    await waitForExact(2);

    // The line itself is the same, but not the one above it.
    const pushed = html.replace("added", "pushed");
    const push = () =>
      tab.getByText("added").evaluate((line) => {
        line.textContent = "pushed";
      });
    for (const next of [push, () => show(FILES, pushed)]) {
      // biome-ignore lint/performance/noAwaitInLoops: first while it is open, then after a reload
      await next();
      await expect(card("line 5")).toHaveText(
        "Asked on another version, line 5See the codeWhy this?"
      );
      await expect(card("line 5").getByRole("link")).toHaveAttribute(
        "href",
        `${REPO}/blob/${HEAD}/src/after.ts#L5`
      );
      await expect(card("old line 4")).toHaveText("Why remove?");
      expect((await readRows(tab)).slice(0, 2)).toEqual([
        "Question about line 5",
        "@@ -4,2 +4,2 @@",
      ]);
      await expect(tab.locator("[data-pogo-asked]")).toHaveText(["-removed"]);
    }
    expect(await getDraft(() => button("Draft 2 in T3 Code").click())).toBe(
      `2 questions about this pull request.\n\n1. ${OLD_LINE}\nWhy remove?\n\n2. ${LAST_LINE}\nWhy this?`
    );
    await context.close();
  });
}

test("shares one list between two tabs", async () => {
  const { add, askButton, bar, button, card, context, field, getDraft, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  const other = await context.newPage();
  await other.goto(FILES);
  await expect(card("line 11", other)).toBeVisible();

  // Both at once.
  await selectLine(other, "new 13");
  await other.getByRole("button", { name: "Ask agent" }).click();
  await other.keyboard.type("Three?");
  await tab.bringToFront();
  await selectLine(tab, "new 12");
  await askButton.click();
  await tab.keyboard.type("Two?");
  await Promise.all([
    tab.keyboard.press("Alt+Enter"),
    other.keyboard.press("Alt+Enter"),
  ]);
  for (const page of [tab, other]) {
    for (const lines of ["line 11", "line 12", "line 13"]) {
      // biome-ignore lint/performance/noAwaitInLoops: one card at a time
      await expect(card(lines, page)).toBeVisible();
    }
  }

  // Saving a question that the other tab removed does not bring it back, and keeps the text.
  await card("line 12").getByRole("button", { name: "Edit question" }).click();
  await field.fill("Still?");
  await card("line 12", other)
    .getByRole("button", { name: "Remove question" })
    .click();
  await expect(card("line 12", other)).toHaveCount(0);
  await tab.bringToFront();
  await field.press("Alt+Enter");
  await expect(field).toHaveValue("Still?");
  await expect(card("line 12", other)).toHaveCount(0);
  await button("Cancel").click();

  await getDraft(() => button("Draft 2 in T3 Code").click());
  await expect(
    other.locator("pogo-questions").getByText("Opened in T3 Code")
  ).toBeVisible();
  await tab.bringToFront();
  await button("Done").click();
  await expect(bar).toBeHidden();
  await expect(other.getByRole("group")).toHaveCount(0);
  await context.close();
});

test("opens T3 Code from the shortcut on another page after an edit that was not saved", async () => {
  const { add, button, card, context, field, getDraft, pressShortcut, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  await button("Edit question").click();
  await field.fill("Two?");
  const other = await context.newPage();
  await other.goto(FILES);
  await card("line 11", other)
    .getByRole("button", { name: "Remove question" })
    .click();
  await expect(card("line 11", other)).toHaveCount(0);
  await other.close();
  await tab.bringToFront();
  await tab.evaluate((address) => {
    history.pushState(null, "", address);
    document.querySelector("table")?.remove();
  }, `${REPO}/pull/123`);
  await expect(field).toHaveCount(0);
  expect(await getDraft(pressShortcut)).toBeNull();
  await context.close();
});

test("keeps the list when T3 Code does not open", async () => {
  const { add, bar, button, card, context, failNextTab, getDraft, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  await add("new 13", "Three?", "line 13");
  await failNextTab();
  await button("Draft 2 in T3 Code").click();
  await expect(bar.getByRole("status")).toHaveText("T3 Code did not open");
  await expect(card("line 11").getByRole("button")).toHaveCount(2);
  expect(await getDraft(() => button("Try again").dblclick())).toContain(
    "2 questions "
  );
  await tab.bringToFront();
  await expect(bar.getByRole("status")).toHaveText("Opened in T3 Code");
  await context.close();
});

test("adds at once and drafts without a commit that takes too long", async () => {
  const {
    add,
    answer,
    answerCommits,
    button,
    context,
    getDraft,
    tab,
    waitForExact,
  } = await start(NEWER_UNIFIED);
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  await answerCommits();
  await answer(`${REPO}/pull/123/files`, buildChanges(BASE, [HEAD]), {
    wait: held,
  });
  await add("removed", "One?", "old line 4");
  await add("added", "Two?", "line 4");
  await add("kept", "Three?", "line 5");
  const started = Date.now();
  expect(
    await getDraft(() => button("Draft 3 in T3 Code").click())
  ).not.toContain("/blob/");
  // Three seconds for all of them together.
  expect(Date.now() - started).toBeLessThan(6000);

  // The search goes on behind a question on the list.
  release();
  await waitForExact(3);
  await tab.bringToFront();
  await button("Edit questions").click();
  expect(await getDraft(() => button("Draft 3 in T3 Code").click())).toContain(
    `\n3. ${LAST_LINE}\nThree?`
  );
  await context.close();
});

test("keeps the commit of a question that starts while another one is added", async () => {
  const extension = await start(NEWER_UNIFIED);
  const { answerCommits, card, context, tab, type, waitForExact } = extension;
  await answerCommits();
  await type("added", "One?");
  const release = await holdList(extension);
  await tab.keyboard.press("Alt+Enter");
  await type("kept", "Two?");
  await release();
  await expect(card("line 4")).toHaveText("One?");
  await tab.keyboard.press("Alt+Enter");
  await expect(card("line 5")).toHaveText("Two?");
  await waitForExact(2);
  await context.close();
});

for (const [name, keys] of [
  ["saved", "Alt+Enter"],
  ["drafted", "ControlOrMeta+Enter"],
] as const) {
  test(`keeps what is typed while an edit is ${name}`, async () => {
    const extension = await start(CLASSIC_SPLIT);
    const { add, button, card, context, field, getDraft, tab } = extension;
    await add("new 11", "One?", "line 11");
    await button("Edit question").click();
    await field.fill("Two?");
    const release = await holdList(extension);
    await tab.keyboard.press(keys);
    await field.fill("Two? Really?");
    await release();
    await expect.poll(() => readStored(extension)).toContain('"Two?"');
    await expect(field).toHaveValue("Two? Really?");
    expect(
      await getDraft(() =>
        // The box takes no keys until the save is done, and nothing shows when that is.
        expect(async () => {
          await tab.keyboard.press("ControlOrMeta+Enter");
          await expect(field).toHaveCount(0, { timeout: 500 });
        }).toPass({ timeout: 5000 })
      )
    ).toBe(`About src/first.ts, line 11: ${FILES}#diff-0aR11\n\nTwo? Really?`);
    await tab.bringToFront();
    await expect(card("line 11")).toHaveText("Two? Really?");
    await context.close();
  });
}

test("reads a file once for all questions about it", async () => {
  const {
    add,
    answerCommits,
    answerFile,
    button,
    context,
    getDraft,
    waitForExact,
  } = await start(NEWER_UNIFIED);
  await answerCommits();
  await add("added", "One?", "line 4");
  await waitForExact(1);
  await answerFile(`${HEAD}/src/after.ts`, null);
  await add("kept", "Two?", "line 5");
  expect(await getDraft(() => button("Draft 2 in T3 Code").click())).toContain(
    `\n2. ${LAST_LINE}\nTwo?`
  );
  await context.close();
});

test("reads a file once for two quick questions about it", async () => {
  const { add, answer, answerCommits, context, waitForExact } =
    await start(NEWER_UNIFIED);
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const file = `${REPO}/blob/${HEAD}/src/after.ts`;
  await answerCommits();
  await answer(file, buildFilePage(NEW_CODE), { wait: held });
  const reads: string[] = [];
  context.on("request", (request) => {
    if (request.url() === file) {
      reads.push(file);
    }
  });
  await add("added", "One?", "line 4");
  await add("kept", "Two?", "line 5");
  release();
  await waitForExact(2);
  expect(reads).toHaveLength(1);
  await context.close();
});

test("keeps the list over an update, and stores nothing of the code", async () => {
  const extension = await start(NEWER_UNIFIED);
  const { add, answerCommits, bar, card, context, tab, update, waitForExact } =
    extension;
  await answerCommits();
  await add("added", "Why add?", "line 4");
  await waitForExact(1);
  const file = "src/after.ts";
  expect(JSON.parse(await readStored(extension))).toEqual([
    {
      questions: {
        [`${REPO}/pull/123`]: {
          isDrafted: false,
          questions: [
            {
              about: { file, lines: "line 4", link: `${FILES}#diff-0bR4` },
              exact: [
                {
                  file,
                  lines: "line 4 at ddddddd",
                  link: `${REPO}/blob/${HEAD}/${file}#L4`,
                },
              ],
              id: expect.any(String),
              position: 4,
              text: "Why add?",
            },
          ],
        },
      },
    },
    { questions: "current" },
  ]);

  await update();
  await add("kept", "Why keep?", "line 5");
  await tab.reload();
  await expect(bar.getByRole("status")).toHaveText("2 questions");
  await expect(card("line 4")).toHaveText("Why add?");

  // Chrome can also put an update in place as it starts, which ends the list.
  await context
    .serviceWorkers()
    .at(-1)
    ?.evaluate("chrome.runtime.onStartup.dispatch()");
  await expect(tab.getByRole("group")).toHaveCount(0);
  await expect(bar).toBeHidden();
  await context.close();
});

test("starts without the old list after a restart, and keeps a new one", async () => {
  const profile = test.info().outputPath("profile");
  const first = await start(CLASSIC_SPLIT, { profile });
  await first.add("new 11", "Old?", "line 11");
  await first.context.close();

  const { add, bar, card, context, tab, worker } = await start(CLASSIC_SPLIT, {
    profile,
  });
  // Pogo is installed anew here, so this stands in for what Chrome says when it starts.
  const startUp = () => worker.evaluate("chrome.runtime.onStartup.dispatch()");
  await add("new 13", "New?", "line 13");
  await expect(bar.getByRole("status")).toHaveText("1 question");
  await expect(card("line 11")).toHaveCount(0);
  await startUp();
  await tab.reload();
  await expect(card("line 13")).toBeVisible();
  expect(await readStored({ worker })).not.toContain("Old?");
  await context.close();
});

test("takes the list off the page with the switch, and brings it back", async () => {
  const { add, bar, card, context, switchAccess, tab } =
    await start(CLASSIC_SPLIT);
  await add("new 11", "One?", "line 11");
  await switchAccess(false);
  await expect(tab.locator("pogo-ask, pogo-questions")).toHaveCount(0);
  await expect(tab.locator("[data-pogo-asked]")).toHaveCount(0);
  await expect(tab.locator("tr")).toHaveCount(4);
  await switchAccess(true);
  await expect(card("line 11")).toHaveText("Asked about line 11One?");
  await expect(bar.getByRole("status")).toHaveText("1 question");
  await context.close();
});

test("stops at what one draft can hold", async () => {
  const { askButton, button, card, context, field, getDraft, tab, type } =
    await start(CLASSIC_SPLIT);
  await type("new 11", "");
  await field.fill("y".repeat(Number(await field.getAttribute("maxlength"))));
  await tab.keyboard.press("Alt+Enter");
  await selectLine(tab, "new 13");
  await askButton.click();
  await expect(field).toHaveAttribute("placeholder", "This draft is full");
  await tab.keyboard.type("lost");
  await expect(field).toHaveValue("");
  await expect(tab.getByRole("button", { name: "Add to list" })).toBeDisabled();
  expect(
    await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))
  ).toHaveLength(8000);
  await tab.bringToFront();
  await button("Done").click();
  await expect(card("line 11")).toHaveCount(0);

  // With some room left, the field takes only what still fits.
  await type("new 11", "");
  const all = Number(await field.getAttribute("maxlength"));
  await field.fill("y".repeat(all - 400));
  await tab.keyboard.press("Alt+Enter");
  await expect(card("line 11")).toBeVisible();
  await type("new 13", "");
  const room = Number(await field.getAttribute("maxlength"));
  expect(room).toBeGreaterThan(50);
  expect(room).toBeLessThan(400);
  await field.fill("z".repeat(room));
  expect(
    await getDraft(() => tab.keyboard.press("ControlOrMeta+Enter"))
  ).toHaveLength(8000);
  await context.close();
});

test("keeps the cards while GitHub redraws, and the bar on a narrow window", async () => {
  const { add, bar, card, context, tab } = await start(
    `<style>@media (prefers-color-scheme: dark) { html { color-scheme: dark } }</style>${NEWER_UNIFIED}`
  );
  await tab.setViewportSize({ height: 700, width: 380 });
  await add("added", "Why add?", "line 4");
  await tab.evaluate(() => {
    const rows = document.querySelector("table tbody");
    const html = [...(rows?.children ?? [])]
      .filter((row) => !row.querySelector("pogo-ask, pogo-questions"))
      .map((row) => row.outerHTML)
      .join("");
    rows?.replaceChildren();
    setTimeout(() => rows?.insertAdjacentHTML("beforeend", html), 100);
  });
  await expect(card("line 4")).toBeVisible();
  await expect(tab.locator("[data-pogo-asked]")).toHaveText(["+added"]);
  await expect(card("line 4")).toHaveText("Why add?");

  await expect(tab.locator("pogo-questions .dark")).toHaveCount(0);
  await tab.emulateMedia({ colorScheme: "dark" });
  await expect(tab.locator("pogo-questions .dark")).toHaveCount(2);
  for (const control of await bar.getByRole("button").all()) {
    // biome-ignore lint/performance/noAwaitInLoops: one button at a time
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  await context.close();
});
