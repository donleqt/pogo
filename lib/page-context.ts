import { browser } from "wxt/browser";

/** Lines selected in a diff. */
export interface Selection {
  file: string;
  /** Names the lines in words, such as "lines 3-5", or "old line 3" for a line the change removes. */
  lines: string;
  /** The address of the first selected line, with the rest highlighted. */
  link: string;
}

export interface PullRequest {
  host: "github";
  kind: "pull-request";
  number: number;
  owner: string;
  repo: string;
  url: string;
}

/** Lists the pull requests that wait for the signed-in user's review. */
export const REVIEW_REQUESTS = "https://github.com/pulls/review-requested";

/** The pages Pogo may run on once the user turns it on. */
export const GITHUB = "https://github.com/*";

/** GitHub answers this search with JSON. It leaves out requests made to a team. */
const WAITING_REVIEWS = `https://github.com/search?${new URLSearchParams({
  q: "is:open is:pr archived:false user-review-requested:@me",
  type: "pullrequests",
})}`;

const PULL_REQUEST =
  /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<repo>[\w.-]+)\/pull\/(?<number>[1-9]\d*)(?=[/?#]|$)/u;

/** GitHub names a line by its file, its side (`L` is old, `R` is new) and its number. */
const LINES =
  /#(?<id>diff-[\da-f]+)(?<range>(?<side>[LR])(?<start>\d+)(?:-(?<endSide>[LR])(?<end>\d+))?)$/u;

/** A renamed file goes by its new path. */
const DIFF_LABEL = /^Diff for: (?:.* renamed to )?/u;

export const readPage = (address = ""): PullRequest | null => {
  const match = PULL_REQUEST.exec(address);
  const { number, owner, repo } = match?.groups ?? {};
  return match && number && owner && repo
    ? {
        host: "github",
        kind: "pull-request",
        number: Number(number),
        owner,
        repo,
        url: match[0],
      }
    : null;
};

/** Puts the lines an address points at into words. */
export const describeLines = (address: string) => {
  const {
    side,
    start,
    endSide = side,
    end = start,
  } = LINES.exec(address)?.groups ?? {};
  const old = side === "L" ? "old " : "";
  if (side !== endSide) {
    return `${old}line ${start} to ${endSide === "L" ? "old" : "new"} line ${end}`;
  }
  return start === end ? `${old}line ${start}` : `${old}lines ${start}-${end}`;
};

/** Finds the file and puts the lines into words. Null while GitHub has not loaded the file. */
const buildSelection = (id: string, range: string): Selection | null => {
  const file =
    document.querySelector<HTMLElement>(`#${id}`)?.dataset.tagsearchPath ??
    // The newer page labels a diff with its file.
    document.querySelector(`table[data-diff-anchor="${id}"]`)?.ariaLabel;
  const link = `${location.href.split("#", 1)[0]}#${id}${range}`;
  return file
    ? { file: file.replace(DIFF_LABEL, ""), lines: describeLines(link), link }
    : null;
};

/** Reads the lines the user dragged over. */
export const readDraggedLines = (): Selection | null => {
  const selected = getSelection();
  const start = selected?.anchorNode;
  const cell = (
    start instanceof Element ? start : start?.parentElement
  )?.closest("td");
  const table = cell?.closest("table");
  const id = table?.dataset.diffAnchor;
  if (!(selected && cell && table && id) || selected.isCollapsed) {
    return null;
  }

  // Split view has a column per side, so the column the drag started in is its side.
  const getLine = ({ cells }: HTMLTableRowElement) =>
    // The newer page names a line on its code. The classic one names it on the
    // line numbers: one before the code in split view, two in unified.
    cells[cell.cellIndex]?.dataset.lineAnchor ??
    (cells[cell.cellIndex - 1]?.id || (cell.cellIndex === 2 && cells[0]?.id));

  // A drag often ends at the start of the next line, which it does not include.
  const hasSelectedText = (code?: Element | null) => {
    const part = selected.getRangeAt(0).cloneRange();
    if (!(code && part.intersectsNode(code))) {
      return false;
    }
    if (!code.contains(part.startContainer)) {
      part.setStart(code, 0);
    }
    if (!code.contains(part.endContainer)) {
      part.setEnd(code, code.childNodes.length);
    }
    return part.toString().trim() !== "";
  };

  const lines = [...table.rows]
    .filter(({ cells }) => {
      const code = cells[cell.cellIndex];
      // The newer page puts a plus or minus before the code.
      return hasSelectedText(code?.querySelector(".diff-text-inner") ?? code);
    })
    .map(getLine)
    .filter((line) => typeof line === "string" && line !== "");
  return lines.length > 0
    ? buildSelection(
        id,
        [...new Set([lines[0], lines.at(-1)])]
          .map((line) => String(line).slice(id.length))
          .join("-")
      )
    : null;
};

/** Reads the lines the address points at, which are the ones picked by their numbers. */
export const readPickedLines = (): Selection | null => {
  const { id, range } = LINES.exec(location.href)?.groups ?? {};
  return id && range ? buildSelection(id, range) : null;
};

/** Takes the picked lines out of the address and lets GitHub know, so the classic page stops marking them. */
export const clearPickedLines = () => {
  if (LINES.test(location.href)) {
    history.replaceState(
      history.state,
      "",
      location.pathname + location.search
    );
    dispatchEvent(new HashChangeEvent("hashchange"));
  }
};

/** The newer page shows a menu this wide at the right end of the line the pointer is on. */
export const LINE_MENU_WIDTH = 28;

/** Finds the code of the first or last selected line. Nothing while its row is not on the page. */
export const findCode = (link: string, end: "first" | "last") => {
  const {
    id,
    side,
    start,
    endSide = side,
    end: last = start,
  } = LINES.exec(link)?.groups ?? {};
  const anchor = `${id}${end === "first" ? `${side}${start}` : `${endSide}${last}`}`;
  const number = document.querySelector(`#${anchor}`);
  const code = number
    ? // Unified view has both numbers before the code.
      number.closest("tr")?.querySelector(`#${anchor} ~ .blob-code`)
    : document.querySelector(`td[data-line-anchor="${anchor}"]`);
  return code instanceof HTMLTableCellElement ? code : undefined;
};

/** Finds the code of every selected line on the page, to mark it. */
export const findSelectedCode = ({ link }: Selection) => {
  const last = findCode(link, "last");
  const rows = [...(last?.closest("table")?.rows ?? [])];
  // Looked up once, because it searches the whole page.
  const first = findCode(link, "first") ?? null;
  const from = rows.findIndex((row) => row.contains(first));
  return last && from !== -1
    ? rows
        .slice(from, rows.findIndex((row) => row.contains(last)) + 1)
        .flatMap(({ cells }) => cells[last.cellIndex] ?? [])
    : [];
};

/** Selects dragged lines again. Lines picked by their numbers stay selected by themselves. */
export const selectAgain = (selection: Selection) => {
  const code = findSelectedCode(selection);
  const [first] = code;
  const last = code.at(-1);
  if (first && last && selection.link !== readPickedLines()?.link) {
    getSelection()?.setBaseAndExtent(first, 0, last, last.childNodes.length);
  }
};

/**
 * Puts an element under the first or last selected line, in a row of its own and
 * in line with the code. The element leaves the page while that line is not on it.
 */
export const placeUnder = (
  selection: Selection | null,
  element: Element,
  end: "first" | "last" = "last"
) => {
  const placed = element.closest("tr");
  const code = selection && findCode(selection.link, end);
  const line = code?.closest("tr");
  if (line && placed?.previousElementSibling === line) {
    return;
  }
  placed?.remove();
  if (!(code && line)) {
    element.remove();
    return;
  }
  const row = document.createElement("tr");
  // GitHub styles its cells by their class, or by being in its table.
  row.style.cssText = "background:none;border:0;user-select:none";
  for (const span of [
    code.cellIndex,
    1,
    line.cells.length - code.cellIndex - 1,
  ].filter(Boolean)) {
    row.insertCell().colSpan = span;
  }
  for (const cell of row.cells) {
    cell.style.cssText = "border:0;padding:0";
  }
  row.cells[1]?.append(element);
  line.after(row);
};

/** Whether GitHub shows its dark theme, which the user can pick apart from the system's. */
export const isDark = () =>
  getComputedStyle(document.documentElement).colorScheme === "dark";

export const getCurrentPage = async () => {
  const [tab] = await browser.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  return readPage(tab?.url);
};

/**
 * Finds the number of waiting reviews in GitHub's answer. Anything but a full
 * answer for a signed-in user is null. Signed out, GitHub counts zero. The count
 * may miss the organizations it lists as protected.
 */
export const findReviewCount = (answer: {
  error?: string;
  payload?: { blackbirdSearchRoute?: Record<string, unknown> };
}): number | null => {
  const {
    errors,
    logged_in: signedIn,
    protected_org_logins: hidden,
    result_count: count,
    warn_limited_results: limited,
  } = answer.payload?.blackbirdSearchRoute ?? {};
  return signedIn === true &&
    limited !== true &&
    [errors, hidden].every(
      (list) => Array.isArray(list) && list.length === 0
    ) &&
    Number.isInteger(count)
    ? Number(count)
    : null;
};

/** Reads how many pull requests wait for the signed-in user's review, or null when GitHub does not say. */
export const readReviewCount = async () => {
  try {
    const response = await fetch(WAITING_REVIEWS, {
      credentials: "include",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    return findReviewCount(await response.json());
  } catch {
    return null;
  }
};
