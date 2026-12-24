// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://github.com/octo-org/hello-world/pull/123/files?w=1" }
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildChanges,
  buildFilePage,
  CLASSIC_SPLIT,
  CLASSIC_UNIFIED,
  NEWER_SPLIT,
  NEWER_UNIFIED,
} from "../test/diff-page";
import {
  clearPickedLines,
  findCode,
  findCommits,
  findFile,
  findSelectedCode,
  placeUnder,
  readDraggedLines,
  readPickedLines,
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

describe("placeUnder", () => {
  it.each([
    [CLASSIC_SPLIT, "#diff-0aL1-L2", ["old 1", "old 2"], [1, 1, 2]],
    [CLASSIC_SPLIT, "#diff-0aR13", ["new 13"], [3, 1]],
    [CLASSIC_UNIFIED, "#diff-0aL4-R4", ["removed", "added"], [2, 1]],
    [NEWER_UNIFIED, "#diff-0bL4-R4", ["-removed", "+added"], [2, 1]],
    [NEWER_SPLIT, "#diff-0bL4", ["-removed"], [1, 1, 2]],
  ])("follows the last line in page %#", (html, hash, code, spans) => {
    document.body.innerHTML = html;
    history.replaceState(null, "", hash);
    const selection = readPickedLines();
    const box = document.createElement("div");
    if (!selection) {
      throw new Error("No lines are picked");
    }
    expect(
      findSelectedCode(selection).map(({ textContent }) => textContent)
    ).toEqual(code);

    placeUnder(selection, box);
    const row = box.closest("tr");
    expect(row?.previousElementSibling?.textContent).toContain(code.at(-1));
    expect([...(row?.cells ?? [])].map(({ colSpan }) => colSpan)).toEqual(
      spans
    );
    expect(box.closest("td")?.cellIndex).toBe(1);
    placeUnder(selection, box);
    expect(box.closest("tr")).toBe(row);

    // GitHub drops the file, then draws it again.
    document.body.innerHTML = "";
    placeUnder(selection, box);
    expect(box.isConnected).toBe(false);
    document.body.innerHTML = html;
    placeUnder(selection, box);
    expect(box.isConnected).toBe(true);
    placeUnder(null, box);
    expect(document.querySelectorAll("tr")).toHaveLength(
      new DOMParser().parseFromString(html, "text/html").querySelectorAll("tr")
        .length
    );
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
