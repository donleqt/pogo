const FILE = "diff-0a";
const RENAMED_FILE = "diff-0b";

const buildClassic = (rows: string) => `
  <p>Description</p>
  <div id="${FILE}" data-tagsearch-path="src/first.ts">
    <table data-diff-anchor="${FILE}">${rows}</table>
  </div>
  <div id="${RENAMED_FILE}" data-tagsearch-path="src/second.ts">
    <table data-diff-anchor="${RENAMED_FILE}">
      <tr>
        <td id="${RENAMED_FILE}L1"></td><td class="blob-code">other old</td>
        <td id="${RENAMED_FILE}R1"></td><td class="blob-code">other new</td>
      </tr>
    </table>
  </div>`;

const buildNewer = (rows: string) => `
  <p>Description</p>
  <table data-diff-anchor="${RENAMED_FILE}" aria-label="Diff for: src/before.ts renamed to src/after.ts">${rows}</table>`;

/** GitHub's classic files page, cut down to what Pogo reads. */
export const CLASSIC_SPLIT = buildClassic(
  [1, 2, 3]
    .map(
      (line) => `<tr>
        <td id="${FILE}L${line}"></td><td class="blob-code">old ${line}</td>
        <td id="${FILE}R${line + 10}"></td><td class="blob-code">new ${line + 10}</td>
      </tr>`
    )
    .join("")
);

export const CLASSIC_UNIFIED = buildClassic(`
  <tr><td id="${FILE}L4"></td><td></td><td class="blob-code">removed</td></tr>
  <tr><td></td><td id="${FILE}R4"></td><td class="blob-code">added</td></tr>
  <tr><td id="${FILE}L5"></td><td id="${FILE}R5"></td><td class="blob-code">kept</td></tr>`);

/** A line number. An empty cell stands where the side has no line. */
const buildNumber = (side: "left" | "right", line?: number) =>
  line
    ? `<td data-diff-cell="line-number" data-diff-side="${side}" data-line-number="${line}">${line}</td>`
    : `<td data-diff-cell="empty" data-diff-side="${side}"></td>`;

const buildCode = (
  anchor: `${"L" | "R"}${number}`,
  text: string,
  type?: "addition" | "deletion"
) =>
  `<td data-diff-cell="text" data-diff-side="${anchor.startsWith("L") ? "left" : "right"}" data-line-anchor="${RENAMED_FILE}${anchor}" data-line-number="${anchor.slice(1)}"><code${
    type
      ? ` data-diff-type="${type}"><span data-diff-text-marker="true">${type === "addition" ? "+" : "-"}</span>`
      : ">"
  }<div data-diff-text-inner="true">${text}</div></code></td>`;

/** The row above the first lines goes by the line before them, as if it were code. */
const HUNK = `<tr><td colspan="4" data-diff-cell="hunk" data-diff-side="left" data-line-anchor="${RENAMED_FILE}R3"><div><button aria-label="Expand file up from line 4"></button><code><div data-diff-text-inner="true">@@ -4,2 +4,2 @@</div></code></div></td></tr>`;

/** GitHub's newer files page, with a renamed file. */
export const NEWER_UNIFIED = buildNewer(`${HUNK}
  <tr>${buildNumber("left", 4)}${buildNumber("right")}${buildCode("L4", "removed", "deletion")}</tr>
  <tr>${buildNumber("left")}${buildNumber("right", 4)}${buildCode("R4", "added", "addition")}</tr>
  <tr>${buildNumber("left", 5)}${buildNumber("right", 5)}${buildCode("R5", "kept")}</tr>`);

export const NEWER_SPLIT = buildNewer(`${HUNK}
  <tr>
    ${buildNumber("left", 4)}${buildCode("L4", "removed", "deletion")}
    ${buildNumber("right", 4)}${buildCode("R4", "added", "addition")}
  </tr>
  <tr>
    ${buildNumber("left")}<td data-diff-cell="empty" data-diff-side="left"></td>
    ${buildNumber("right", 5)}${buildCode("R5", "new", "addition")}
  </tr>`);

/** The newer page for somebody signed out. It has classes where the signed-in one has attributes, and no line numbers to read. */
export const signOut = (html: string) =>
  html
    .replaceAll(
      /data-diff-cell="hunk" data-diff-side="left" data-line-anchor="[^"]*"/gu,
      'class="diff-hunk-cell"'
    )
    .replaceAll(
      / data-(?:diff-(?:cell|side|type)|line-number)="[^"]*"/gu,
      ' class="focusable-grid-cell"'
    )
    .replaceAll(
      /data-diff-text-(?<part>\w+)="true"/gu,
      'class="diff-text-$<part>"'
    );

/** GitHub's answer for the newer files page, cut down to what Pogo reads. Commits are oldest first. */
export const buildChanges = (
  base: string,
  commits: string[],
  selectedRange?: { baseOid: string; headOid: string }
) => ({
  payload: {
    [selectedRange
      ? "pullRequestsChangesWithRangeRoute"
      : "pullRequestsChangesRoute"]: {
      commits: commits.map((oid) => ({ oid })),
      comparison: {
        fullDiff: { baseOid: base, headOid: commits.at(-1) ?? "" },
        selectedRange,
      },
    },
  },
});

/**
 * GitHub's page for a file. Signed in, the code is only in the lines it draws,
 * up to 1000. Signed out, it is also whole in the page's data. A file shown as
 * a document has no lines.
 */
export const buildFilePage = (
  lines: string[],
  { isDocument = false, signedIn = false } = {}
) => `
  <script type="application/json" data-target="react-app.embeddedData">${JSON.stringify(
    signedIn
      ? {}
      : {
          payload: {
            "codeViewBlobLayoutRoute.StyledBlob": { rawLines: lines },
          },
        }
  )}</script>
  ${
    isDocument
      ? "<article>A document</article>"
      : lines
          .slice(0, 1000)
          .map(
            (line, index) =>
              `<div id="LC${index + 1}" class="react-file-line"><span>${line}</span>${line ? "" : "\n"}</div>`
          )
          .join("")
  }`;
