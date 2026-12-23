const OLD_FILE = "diff-0a";
const RENAMED_FILE = "diff-0b";

/** GitHub's classic files page in split view, cut down to what Pogo reads. */
export const CLASSIC_SPLIT = `
  <p>Description</p>
  <div id="${OLD_FILE}" data-tagsearch-path="src/first.ts">
    <table data-diff-anchor="${OLD_FILE}">
      ${[1, 2, 3]
        .map(
          (line) => `<tr>
            <td id="${OLD_FILE}L${line}"></td><td>old ${line}</td>
            <td id="${OLD_FILE}R${line + 10}"></td><td>new ${line + 10}</td>
          </tr>`
        )
        .join("")}
    </table>
  </div>
  <div id="${RENAMED_FILE}" data-tagsearch-path="src/second.ts">
    <table data-diff-anchor="${RENAMED_FILE}">
      <tr>
        <td id="${RENAMED_FILE}L1"></td><td>other old</td>
        <td id="${RENAMED_FILE}R1"></td><td>other new</td>
      </tr>
    </table>
  </div>`;

/** GitHub's newer files page in unified view, with a renamed file. */
export const NEWER_UNIFIED = `
  <p>Description</p>
  <table data-diff-anchor="${RENAMED_FILE}" aria-label="Diff for: src/before.ts renamed to src/after.ts">
    <tr><td>4</td><td></td><td data-line-anchor="${RENAMED_FILE}L4">removed</td></tr>
    <tr><td></td><td>4</td><td data-line-anchor="${RENAMED_FILE}R4"><span>+</span><div class="diff-text-inner">added</div></td></tr>
    <tr><td>5</td><td>5</td><td data-line-anchor="${RENAMED_FILE}R5">kept</td></tr>
  </table>`;
