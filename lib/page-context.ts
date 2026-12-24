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
  selection?: Selection;
  url: string;
}

/** Lists the pull requests that wait for the signed-in user's review. */
export const REVIEW_REQUESTS = "https://github.com/pulls/review-requested";

/** The pages Pogo may read once the user turns on the review count. */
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

/**
 * Finds the first and last selected line, and the file they are in. It runs
 * inside the page, so it can use nothing from outside itself. Dragged text wins
 * over `picked`, the file and lines in the address.
 */
const findSelection = (picked: { id: string; range: string } | null) => {
  const selected = getSelection();
  const start = selected?.anchorNode;
  const cell = (
    start instanceof Element ? start : start?.parentElement
  )?.closest("td");
  const table = cell?.closest("table");

  // Split view has a column per side, so the column the drag started in is its side.
  const getLine = ({ cells }: HTMLTableRowElement, column: number) =>
    // The newer page names a line on its code. The classic one names it on the
    // line numbers: one before the code in split view, two in unified.
    cells[column]?.dataset.lineAnchor ??
    (cells[column - 1]?.id || (column === 2 && cells[0]?.id));

  // A drag often ends at the start of the next line, which it does not include.
  const hasSelectedText = (code?: Element | null) => {
    const part = selected?.getRangeAt(0).cloneRange();
    if (!(code && part?.intersectsNode(code))) {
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

  const dragged =
    cell && table?.dataset.diffAnchor
      ? [...table.rows]
          .filter(({ cells }) => {
            const code = cells[cell.cellIndex];
            // The newer page puts a plus or minus before the code.
            return hasSelectedText(
              code?.querySelector(".diff-text-inner") ?? code
            );
          })
          .map((row) => getLine(row, cell.cellIndex))
          .filter((line) => typeof line === "string" && line !== "")
      : [];
  const id = dragged.length > 0 ? table?.dataset.diffAnchor : picked?.id;

  return {
    file: id
      ? (document.querySelector<HTMLElement>(`#${id}`)?.dataset.tagsearchPath ??
        document.querySelector(`table[data-diff-anchor="${id}"]`)?.ariaLabel)
      : null,
    hash:
      id && dragged.length > 0
        ? `#${id}${[...new Set([dragged[0], dragged.at(-1)])].map((line) => String(line).slice(id.length)).join("-")}`
        : picked && `#${picked.id}${picked.range}`,
  };
};

export const getCurrentPage = async (): Promise<PullRequest | null> => {
  const [tab] = await browser.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  const page = readPage(tab?.url);
  if (!(page && tab?.id && tab.url)) {
    return page;
  }

  const { id, range } = LINES.exec(tab.url)?.groups ?? {};
  // The actions still work on a page the browser does not let Pogo read.
  const [frame] = await browser.scripting
    .executeScript({
      args: [id && range ? { id, range } : null],
      func: findSelection,
      // Read now, even if the page is still loading.
      injectImmediately: true,
      target: { tabId: tab.id },
    })
    .catch(() => []);
  const { file, hash } = frame?.result ?? {};
  if (!(file && hash)) {
    return page;
  }
  const link = tab.url.split("#", 1)[0] + hash;
  return {
    ...page,
    selection: {
      // The newer page labels a diff with its file.
      file: file.replace(DIFF_LABEL, ""),
      lines: describeLines(link),
      link,
    },
  };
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
