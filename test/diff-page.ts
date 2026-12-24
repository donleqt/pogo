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

/** GitHub's newer files page, with a renamed file. */
export const NEWER_UNIFIED = buildNewer(`
  <tr><td>4</td><td></td><td data-line-anchor="${RENAMED_FILE}L4">removed</td></tr>
  <tr><td></td><td>4</td><td data-line-anchor="${RENAMED_FILE}R4"><span>+</span><div class="diff-text-inner">added</div></td></tr>
  <tr><td>5</td><td>5</td><td data-line-anchor="${RENAMED_FILE}R5">kept</td></tr>`);

export const NEWER_SPLIT = buildNewer(`
  <tr>
    <td>4</td><td data-line-anchor="${RENAMED_FILE}L4">removed</td>
    <td>4</td><td data-line-anchor="${RENAMED_FILE}R4">added</td>
  </tr>
  <tr>
    <td></td><td></td>
    <td>5</td><td data-line-anchor="${RENAMED_FILE}R5">new</td>
  </tr>`);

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
