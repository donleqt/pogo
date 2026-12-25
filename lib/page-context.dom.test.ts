// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://github.com/octo-org/hello-world/pull/123/files?w=1" }
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildChanges,
  buildFilePage,
  CLASSIC_SPLIT,
  CLASSIC_UNIFIED,
  NEWER_SPLIT,
  NEWER_UNIFIED,
  signOut,
} from "../test/diff-page";
import {
  clearPickedLines,
  findCode,
  findCommits,
  findExactLines,
  findFile,
  findPlace,
  findPosition,
  findSelectedCode,
  markAsked,
  placeRows,
  readDraggedLines,
  readLines,
  readPickedLines,
  removePlaced,
  selectAgain,
} from "./page-context";

const FILES = "https://github.com/octo-org/hello-world/pull/123/files?w=1";

const findText = (text: string) => {
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    if (texts.currentNode.nodeValue === text) {
      return texts.currentNode;
    }
  }
  throw new Error(`"${text}" is not on the page`);
};

/** Selects from the start of one text to the end of another. */
const drag = (from: string, to: string, end = to.length) =>
  getSelection()?.setBaseAndExtent(findText(from), 0, findText(to), end);

beforeEach(() => {
  getSelection()?.removeAllRanges();
  history.replaceState(null, "", FILES);
});

describe("readDraggedLines", () => {
  it.each([
    [
      CLASSIC_SPLIT,
      "old 1",
      "old 3",
      "src/first.ts",
      "old lines 1-3",
      "0aL1-L3",
    ],
    [
      CLASSIC_SPLIT,
      "new 12",
      "other new",
      "src/first.ts",
      "lines 12-13",
      "0aR12-R13",
    ],
    [
      CLASSIC_UNIFIED,
      "removed",
      "added",
      "src/first.ts",
      "old line 4 to new line 4",
      "0aL4-R4",
    ],
    [
      NEWER_UNIFIED,
      "removed",
      "added",
      "src/after.ts",
      "old line 4 to new line 4",
      "0bL4-R4",
    ],
    [NEWER_SPLIT, "added", "new", "src/after.ts", "lines 4-5", "0bR4-R5"],
    [
      signOut(NEWER_SPLIT),
      "added",
      "new",
      "src/after.ts",
      "lines 4-5",
      "0bR4-R5",
    ],
  ])("reads a drag in page %#", (html, from, to, file, lines, hash) => {
    document.body.innerHTML = html;
    drag(from, to);
    const selection = { file, lines, link: `${FILES}#diff-${hash}` };
    expect(readDraggedLines()).toEqual(selection);

    getSelection()?.removeAllRanges();
    selectAgain(selection);
    expect(readDraggedLines()).toEqual(selection);
  });

  it("leaves out a line the drag only touches", () => {
    document.body.innerHTML = NEWER_UNIFIED;
    drag("removed", "added", 0);
    expect(readDraggedLines()?.lines).toBe("old line 4");

    // An added line without code still has its plus.
    document.body.innerHTML = NEWER_SPLIT.replace(">new<", "><");
    const code = findCode(`${FILES}#diff-0bR4-R5`, "last");
    getSelection()?.setBaseAndExtent(
      findText("added"),
      0,
      code ?? document,
      code?.childNodes.length ?? 0
    );
    expect(readDraggedLines()?.lines).toBe("line 4");
  });

  it("does not take the row above the first lines for code", () => {
    document.body.innerHTML = NEWER_UNIFIED;
    drag("@@ -4,2 +4,2 @@", "@@ -4,2 +4,2 @@");
    expect(readDraggedLines()).toBeNull();
    expect(findCode(`${FILES}#diff-0bR3`, "last")).toBeUndefined();
  });

  it("finds nothing outside the diff or in a click", () => {
    document.body.innerHTML = CLASSIC_SPLIT;
    drag("Description", "Description");
    expect(readDraggedLines()).toBeNull();
    drag("old 1", "old 1", 0);
    expect(readDraggedLines()).toBeNull();
  });
});

describe("readPickedLines", () => {
  it("reads the address once the file is on the page", () => {
    history.replaceState(null, "", "#diff-0bR4-R5");
    document.body.innerHTML = "";
    expect(readPickedLines()).toBeNull();

    document.body.innerHTML = NEWER_UNIFIED;
    expect(readPickedLines()).toEqual({
      file: "src/after.ts",
      lines: "lines 4-5",
      link: `${FILES}#diff-0bR4-R5`,
    });

    clearPickedLines();
    expect(location.href).toBe(FILES);
    expect(readPickedLines()).toBeNull();
  });
});

/** Finds lines by their hash in the address. */
const pick = (hash: string) => {
  history.replaceState(null, "", hash);
  const selection = readPickedLines();
  if (!selection) {
    throw new Error("No lines are picked");
  }
  return selection;
};

describe("placeRows", () => {
  it.each([
    [CLASSIC_SPLIT, "#diff-0aL1-L2", ["old 1", "old 2"], [1, 1, 2]],
    [CLASSIC_SPLIT, "#diff-0aR13", ["new 13"], [3, 1]],
    [CLASSIC_UNIFIED, "#diff-0aL4-R4", ["removed", "added"], [2, 1]],
    [NEWER_UNIFIED, "#diff-0bL4-R4", ["-removed", "+added"], [2, 1]],
    [NEWER_SPLIT, "#diff-0bL4", ["-removed"], [1, 1, 2]],
    [signOut(NEWER_SPLIT), "#diff-0bL4", ["-removed"], [1, 1, 2]],
  ])("follows the last line in page %#", (html, hash, code, spans) => {
    document.body.innerHTML = html;
    const selection = pick(hash);
    const box = document.createElement("div");
    const place = () => placeRows([{ at: "last", element: box, selection }]);
    expect(
      findSelectedCode(selection).map(({ textContent }) => textContent)
    ).toEqual(code);

    place();
    const row = box.closest("tr");
    expect(row?.previousElementSibling?.textContent).toContain(code.at(-1));
    expect([...(row?.cells ?? [])].map(({ colSpan }) => colSpan)).toEqual(
      spans
    );
    expect(box.closest("td")?.cellIndex).toBe(1);
    place();
    expect(box.closest("tr")).toBe(row);

    // GitHub drops the file, then draws it again.
    document.body.innerHTML = "";
    place();
    expect(box.isConnected).toBe(false);
    document.body.innerHTML = html;
    place();
    expect(box.isConnected).toBe(true);
    removePlaced(box);
    expect(document.querySelectorAll("tr")).toHaveLength(
      new DOMParser().parseFromString(html, "text/html").querySelectorAll("tr")
        .length
    );
  });

  it("keeps the order of what shares a place, and moves nothing that is there", () => {
    document.body.innerHTML = signOut(NEWER_UNIFIED);
    const line = pick("#diff-0bR4");
    const build = (at: "last" | "top", id: string) => ({
      at,
      element: Object.assign(document.createElement("i"), { id }),
      selection: line,
    });
    const items = [
      build("last", "a"),
      build("top", "b"),
      build("last", "c"),
      build("top", "d"),
    ];
    placeRows(items);
    const rows = [...document.querySelectorAll("tr")];
    expect(
      rows.map((row) => row.querySelector("i")?.id ?? row.textContent.trim())
    ).toEqual([
      "b",
      "d",
      "@@ -4,2 +4,2 @@",
      "4-removed",
      "4+added",
      "a",
      "c",
      "55kept",
    ]);
    placeRows(items);
    expect([...document.querySelectorAll("tr")]).toEqual(rows);

    // They hold no code, and the rows they are in are not lines.
    expect(findSelectedCode(pick("#diff-0bR4-R5"))).toHaveLength(2);
    placeRows([build("top", "e"), ...items.slice(0, 1)]);
    expect(document.querySelector("tbody i")?.id).toBe("e");
  });
});

describe("markAsked", () => {
  it("marks the lines somebody asked about, and no others", () => {
    document.body.innerHTML = CLASSIC_SPLIT;
    const getMarked = () =>
      [...document.querySelectorAll("[data-pogo-asked]")].map(
        ({ textContent }) => textContent
      );
    markAsked([pick("#diff-0aL1"), pick("#diff-0aR12-R13")]);
    expect(getMarked()).toEqual(["old 1", "new 12", "new 13"]);
    markAsked([pick("#diff-0aR13")]);
    expect(getMarked()).toEqual(["new 13"]);
    markAsked([]);
    expect(getMarked()).toEqual([]);
  });
});

describe("findPosition", () => {
  it.each([CLASSIC_UNIFIED, NEWER_UNIFIED, NEWER_SPLIT, signOut(NEWER_SPLIT)])(
    "puts a removed line by the new lines around it in page %#",
    (html) => {
      document.body.innerHTML = html;
      const id = html === CLASSIC_UNIFIED ? "0a" : "0b";
      const [removed, added, last] = ["L4", "R4", "R5"].map((line) =>
        findPosition(pick(`#diff-${id}${line}`))
      );
      expect(added).toBe(4);
      expect(last).toBe(5);
      // Also when both are in one row.
      expect(removed).toBeLessThan(4);
    }
  );
});

describe("findPlace", () => {
  it.each([
    [CLASSIC_UNIFIED, "0a"],
    [NEWER_UNIFIED, "0b"],
    [signOut(NEWER_UNIFIED), "0b"],
  ])("follows lines through a change in page %#", (html, id) => {
    document.body.innerHTML = html;
    const [added, both] = ["R4", "L4-R4"].map((range) =>
      pick(`#diff-${id}${range}`)
    );
    if (!(added && both)) {
      throw new Error("No lines are picked");
    }
    const known = readLines(added.link);
    const knownBoth = readLines(both.link);
    expect(findPlace(added, known)).toBe("here");
    expect(findPlace(both, knownBoth)).toBe("here");
    // Nothing says what the code was.
    expect(findPlace(added)).toBe("unclear");
    expect(findPlace(added, null)).toBe("unclear");

    // The line itself is the same, but the one after it is not.
    findText("kept").nodeValue = "pushed";
    expect(findPlace(added, known)).toBe("changed");
    document.body.innerHTML = html;
    expect(findPlace(added, known)).toBe("here");

    // Only the old side is another one.
    findText("removed").nodeValue = "pushed";
    expect(findPlace(added, known)).toBe("here");
    expect(findPlace(both, knownBoth)).toBe("changed");

    // Its rows are not drawn now, then the whole file is not.
    document.body.innerHTML = html;
    findText("added").parentElement?.closest("tr")?.remove();
    expect(findPlace(added, known)).toBe("unclear");
    document.body.innerHTML = "";
    expect(findPlace(added, known)).toBe("gone");
  });
});

describe("findCommits", () => {
  const commits = ["c1", "c2", "c3", "c4", "c5"];

  it("reads the whole pull request, with the latest older commits", () => {
    expect(findCommits(buildChanges("base", commits))).toEqual({
      left: "base",
      older: ["c4", "c3", "c2"],
      right: "c5",
    });
  });

  it("reads only the commits the user picked", () => {
    expect(
      findCommits(
        buildChanges("base", commits, { baseOid: "c2", headOid: "c3" })
      )
    ).toEqual({ left: "c2", older: [], right: "c3" });
  });

  it("names no commit when GitHub changes its answer", () => {
    for (const answer of [{}, { payload: { pullRequestsChangesRoute: {} } }]) {
      expect(findCommits(answer)).toEqual({ left: "", older: [], right: "" });
    }
  });
});

describe("findFile", () => {
  const lines = ["if (a) {", "", "\tb();", "}"];

  it("reads the code signed out and signed in", () => {
    const file = { code: lines, isCut: false, isDrawn: true };
    expect(findFile(buildFilePage(lines))).toEqual(file);
    expect(findFile(buildFilePage(lines, { signedIn: true }))).toEqual(file);
  });

  it("leaves out Windows line endings, which a diff does not show", () => {
    expect(
      findFile(buildFilePage(lines.map((line) => `${line}\r`))).code
    ).toEqual(lines);
  });

  it("knows a document from code", () => {
    expect(findFile(buildFilePage(lines, { isDocument: true }))).toEqual({
      code: lines,
      isCut: false,
      isDrawn: false,
    });
  });

  it("knows that a long file goes on", () => {
    const long = Array.from({ length: 1200 }, (_, line) => `line ${line}`);
    expect(findFile(buildFilePage(long))).toMatchObject({
      code: long,
      isCut: false,
    });
    expect(findFile(buildFilePage(long, { signedIn: true }))).toMatchObject({
      code: long.slice(0, 1000),
      isCut: true,
    });
  });

  it.each(["", "Not found", buildFilePage([], { signedIn: true })])(
    "finds no code in page %#",
    (html) => {
      expect(findFile(html).code).toEqual([]);
    }
  );
});

describe("findExactLines", () => {
  /** Two questions about one file, and GitHub's answers to the reads of it, which come later. */
  const askTwice = (commit: string) => {
    const answers: ((body: string | null) => void)[] = [];
    vi.stubGlobal(
      "fetch",
      (_: string, { signal }: { signal: AbortSignal }) =>
        new Promise((done, fail) => {
          signal.addEventListener("abort", () => fail(signal.reason));
          answers.push((body) =>
            done(new Response(body, { status: body === null ? 500 : 200 }))
          );
        })
    );
    // The classic page names the commits itself.
    document.body.innerHTML = `<details-menu src="/octo-org/hello-world/pull/123/show_toc?sha1=${commit}&sha2=${commit}"></details-menu>${CLASSIC_UNIFIED}`;
    drag("added", "added");
    const lines = readDraggedLines();
    if (!lines) {
      throw new Error("No lines are selected");
    }
    const ask = (signal = new AbortController().signal) =>
      findExactLines(lines, signal);
    return { answers, ask };
  };
  const file = buildFilePage(["one", "two", "three", "added", "kept"]);

  it("reads a file again after GitHub turned it down", async () => {
    const { answers, ask } = askTwice("1".repeat(40));
    const both = [ask(), ask()];
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    answers[0]?.(null);
    expect(await Promise.all(both)).toEqual([null, null]);

    const again = ask();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]?.(file);
    expect(await again).toHaveLength(1);
    expect(await ask()).toHaveLength(1);
    expect(answers).toHaveLength(2);
  });

  it("goes on for one question when the other is cancelled", async () => {
    const { answers, ask } = askTwice("2".repeat(40));
    const cancelled = new AbortController();
    const first = ask(cancelled.signal);
    const second = ask();
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    cancelled.abort();
    expect(await first).toBeNull();
    answers[0]?.(file);
    expect(await second).toHaveLength(1);
    expect(answers).toHaveLength(1);
  });

  it("stops the read when every question is cancelled, and starts a new one", async () => {
    const { answers, ask } = askTwice("3".repeat(40));
    const cancelled = new AbortController();
    const both = [ask(cancelled.signal), ask(cancelled.signal)];
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    cancelled.abort();
    const again = ask();
    expect(await Promise.all(both)).toEqual([null, null]);
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]?.(file);
    expect(await again).toHaveLength(1);
  });
});
