import { browser } from "wxt/browser";

/** Lines selected in a diff. */
export interface Selection {
  file: string;
  /** Names the lines in words, such as "lines 3-5", or "old line 3" for a line the change removes. */
  lines: string;
  /** The address of the first selected line, with the rest highlighted. */
  link: string;
}

/** Lines on one side of a diff. */
interface Side {
  /** The numbers of the first and last line. */
  ends: number[];
  /** The file and side in the diff, as in `diff-0aR`. */
  side: string;
}

/** Lines whose code is known, to tell whether the page still shows them. */
export interface KnownLines extends Side {
  /** The file on that side, line by line. It never leaves this page. */
  code: (string | null | undefined)[];
  /** Whether `code` leaves out some of the file. */
  isCut: boolean;
}

/** Lines of a file at one commit, where no push can change them. */
export interface ExactLines extends KnownLines, Selection {}

/**
 * Where some lines are now. `changed` when the page shows other code, `unclear`
 * when their code is not known or they are not in view, and `gone` while their
 * file is not on the page.
 */
export type Place = "changed" | "gone" | "here" | "unclear";

/** The commits on both sides of a diff. */
interface Commits {
  left: string;
  /** Commits the right side may still be at when the page is older than the pull request, newest first. */
  older: string[];
  right: string;
}

/** What Pogo reads in GitHub's answer for its newer files page. */
interface ChangesRoute {
  commits?: { oid: string }[];
  comparison?: Partial<
    Record<"fullDiff" | "selectedRange", { baseOid?: string; headOid?: string }>
  >;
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

/** GitHub answers this search with JSON. It counts what the list above shows, also requests made to a team. */
const WAITING_REVIEWS = `https://github.com/search?${new URLSearchParams({
  q: "is:open is:pr archived:false review-requested:@me",
  type: "pullrequests",
})}`;

const PULL_REQUEST =
  /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<repo>[\w.-]+)\/pull\/(?<number>[1-9]\d*)(?=[/?#]|$)/u;

/** The pages of a pull request that show its diff, whole or for some commits. */
const DIFF_PAGE = /^\/(?:files|changes|commits\/[\da-f]+)(?=[/?#]|$)/u;

/** GitHub names a line by its file, its side (`L` is old, `R` is new) and its number. */
const LINES =
  /#(?<id>diff-[\da-f]+)(?<range>(?<side>[LR])(?<start>\d+)(?:-(?<endSide>[LR])(?<end>\d+))?)$/u;

/** A renamed file goes by its new path. */
const DIFF_LABEL = /^Diff for: (?:(?<old>.*) renamed to )?/u;

const COMMIT = /^[\da-f]{40,64}$/u;

/** An empty line holds only a line break. A diff leaves out the `\r` of Windows line endings. */
const LINE_END = /\r?\n?$/u;

/** The code without the plus or minus the newer page puts before it. The class is there signed out, and the attribute signed in. */
const NEWER_TEXT = "[data-diff-text-inner], .diff-text-inner";

/** The code of a line on either page. */
const CODE = ".blob-code, [data-line-anchor]";

/** The newer page names the row above some lines by the line before them, as if it were code. */
const NOT_HUNK = ':not([data-diff-cell="hunk"])';

/** Each older commit costs a request, and most of the time a push or two is all the page missed. */
const MAX_OLDER_COMMITS = 3;

/** Signed in, GitHub's page for a file stops after this many lines. */
const MAX_FILE_LINES = 1000;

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

/** Finds the pull request whose diff an address shows. */
export const readDiffPage = (address: string) => {
  const page = readPage(address);
  return page && DIFF_PAGE.test(address.slice(page.url.length)) ? page : null;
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

/** Splits the lines a link points at by the side they are on. */
const splitSides = (link: string): Side[] => {
  const {
    id,
    side,
    start,
    endSide = side,
    end = start,
  } = LINES.exec(link)?.groups ?? {};
  return side === endSide
    ? [{ ends: [Number(start), Number(end)], side: `${id}${side}` }]
    : [
        { ends: [Number(start), Number(start)], side: `${id}${side}` },
        { ends: [Number(end), Number(end)], side: `${id}${endSide}` },
      ];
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
  const hasSelectedText = (code: Element) => {
    const part = selected.getRangeAt(0).cloneRange();
    if (!part.intersectsNode(code)) {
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
      return (
        code?.matches(NOT_HUNK) &&
        hasSelectedText(code.querySelector(NEWER_TEXT) ?? code)
      );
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

const findTable = (link: string) =>
  document.querySelector<HTMLTableElement>(
    `table[data-diff-anchor="${LINES.exec(link)?.groups?.id}"]`
  );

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
    : document.querySelector(`td[data-line-anchor="${anchor}"]${NOT_HUNK}`);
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
        // Not the rows between them that hold something of Pogo's.
        .filter((cell) => cell.matches(CODE))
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

/** Marks the lines somebody asked about, and only those. */
export const ASKED = "data-pogo-asked";

export const markAsked = (asked: Selection[]) => {
  const cells = new Set(asked.flatMap(findSelectedCode));
  for (const cell of document.querySelectorAll(`[${ASKED}]`)) {
    if (!cells.has(cell as HTMLTableCellElement)) {
      cell.removeAttribute(ASKED);
    }
  }
  for (const cell of cells) {
    cell.setAttribute(ASKED, "");
  }
};

/** Builds a row that holds an element in the second of these columns, or in the only one. */
const buildRow = (element: Element, spans: number[]) => {
  const row = document.createElement("tr");
  // GitHub styles its cells by their class, or by being in its table.
  row.style.cssText = "background:none;border:0;user-select:none";
  for (const span of spans.filter(Boolean)) {
    const cell = row.insertCell();
    cell.colSpan = span;
    cell.style.cssText = "border:0;padding:0";
  }
  row.cells[spans.length > 1 ? 1 : 0]?.append(element);
  return row;
};

/** Takes an element off the page, with the row it was in. */
export const removePlaced = (element: Element) => {
  element.closest("tr")?.remove();
  element.remove();
};

/** An element, and where it goes: under the first or last line of a selection, or on top of its file. */
export interface Placed {
  at: "first" | "last" | "top";
  element: Element;
  selection: Selection;
}

/** Finds the line an element goes under, or the lines it goes on top of, and the columns for its row. */
const findAnchor = ({ at, selection }: Placed) => {
  if (at === "top") {
    const lines = findTable(selection.link)?.tBodies[0];
    return (
      lines && {
        anchor: lines,
        spans: [
          [...(lines.rows[0]?.cells ?? [])].reduce(
            (sum, { colSpan }) => sum + colSpan,
            0
          ),
        ],
      }
    );
  }
  const code = findCode(selection.link, at);
  const line = code?.closest("tr");
  return code && line
    ? {
        anchor: line,
        // In line with the code.
        spans: [code.cellIndex, 1, line.cells.length - code.cellIndex - 1],
      }
    : undefined;
};

/**
 * Puts elements in rows of their own. Those in the same place keep their order.
 * An element leaves the page while its place is not on it.
 */
export const placeRows = (items: Placed[]) => {
  const last = new Map<Element, Element>();
  for (const item of items) {
    const { at, element } = item;
    const row = element.closest("tr");
    const target = findAnchor(item);
    if (!target) {
      removePlaced(element);
      continue;
    }
    const { anchor, spans } = target;
    const before = last.get(anchor) ?? (at === "top" ? null : anchor);
    if (
      row?.previousElementSibling === before &&
      (before || row.parentElement === anchor)
    ) {
      // Moving it for nothing would take the focus from it.
      last.set(anchor, row);
      continue;
    }
    removePlaced(element);
    const next = buildRow(element, spans);
    if (before) {
      before.after(next);
    } else {
      anchor.prepend(next);
    }
    last.set(anchor, next);
  }
};

/**
 * Finds where lines come in their file, to sort by. Old lines follow the new
 * line above them, because both sides count for themselves.
 */
export const findPosition = ({ link }: Selection) => {
  const { id, side, start } = LINES.exec(link)?.groups ?? {};
  if (side === "R") {
    return Number(start);
  }
  const row = findCode(link, "first")?.closest("tr");
  const above = [...(row?.closest("table")?.rows ?? [])]
    .slice(0, row?.rowIndex ?? 0)
    .flatMap(({ cells }) => [...cells])
    .findLast((cell) =>
      cell.matches(
        `:is([id^="${id}R"], [data-line-anchor^="${id}R"])${NOT_HUNK}`
      )
    );
  return (
    Number(
      (above?.id || above?.dataset.lineAnchor)?.slice(`${id}R`.length) ?? 0
    ) +
    Number(start) / 1e7
  );
};

/** Finds the path a file had on the old side. */
const findOldPath = (id: string, path: string) =>
  document
    .querySelector<HTMLElement>(`#${id} .file-info a[title*=" → "]`)
    ?.title.split(" → ", 1)[0] ??
  DIFF_LABEL.exec(
    document.querySelector(`table[data-diff-anchor="${id}"]`)?.ariaLabel ?? ""
  )?.groups?.old ??
  path;

/** Reads every line GitHub has drawn on one side of a file, each at the index of its number. */
const readDrawnCode = (side: string) => {
  const drawn: KnownLines["code"] = [];
  for (const cell of document.querySelectorAll<HTMLTableCellElement>(
    `table[data-diff-anchor="${side.slice(0, -1)}"] td:is([id^="${side}"], [data-line-anchor^="${side}"], [data-diff-cell="line-number"][data-diff-side="${side.endsWith("L") ? "left" : "right"}"])${NOT_HUNK}`
  )) {
    // The newer page names a line that did not change by its new number only, so its old one is read from the numbers.
    const line = [...(cell.closest("tr")?.cells ?? [])]
      .slice(cell.cellIndex)
      .find((next) => next.matches(CODE));
    drawn[
      Number(
        cell.dataset.lineAnchor?.slice(side.length) ??
          (cell.id.slice(side.length) || cell.dataset.lineNumber)
      ) - 1
    ] = (
      line?.querySelector(`${NEWER_TEXT}, .blob-code-inner`) ?? line
    )?.textContent;
  }
  return drawn;
};

/** Reads the code around selected lines as the page shows it now, for each side they are on. */
export const readLines = (link: string): KnownLines[] =>
  splitSides(link).map((lines) => ({
    ...lines,
    code: readDrawnCode(lines.side),
    isCut: true,
  }));

/** Whether no drawn line has other code. It takes them all, because a lone bracket is the same in many commits. */
const isSameCode = ({ code, isCut }: KnownLines, drawn: KnownLines["code"]) =>
  // This skips the numbers that are not drawn.
  drawn.every(
    (text, index) =>
      code[index] === text || (isCut && code[index] === undefined)
  );

const areDrawn = ({ code, ends }: KnownLines, drawn: KnownLines["code"]) =>
  ends.every((line) => line - 1 in drawn && line <= code.length);

/** Reads each side of a file only once, for many questions about one unchanged page. */
export const createDrawnReader = (): typeof readDrawnCode => {
  const sides = new Map<string, KnownLines["code"]>();
  return (side) => {
    const drawn = sides.get(side) ?? readDrawnCode(side);
    sides.set(side, drawn);
    return drawn;
  };
};

/** Finds out where lines are now, from what their code was. */
export const findPlace = (
  { link }: Selection,
  known?: KnownLines[] | null,
  readDrawn = readDrawnCode
): Place => {
  if (!findTable(link)?.querySelector(CODE)) {
    return "gone";
  }
  const sides = (known ?? []).map(
    (lines) => [lines, readDrawn(lines.side)] as const
  );
  if (!sides.every((side) => isSameCode(...side))) {
    return "changed";
  }
  return known && sides.every((side) => areDrawn(...side)) ? "here" : "unclear";
};

/** Finds the commits in GitHub's answer for its newer files page. */
export const findCommits = (answer: {
  payload?: Record<string, ChangesRoute | undefined>;
}): Commits => {
  const {
    pullRequestsChangesRoute: all,
    // Only some of the commits, picked by the user.
    pullRequestsChangesWithRangeRoute: some,
  } = answer.payload ?? {};
  const { baseOid: left = "", headOid: right = "" } =
    (some ? some.comparison?.selectedRange : all?.comparison?.fullDiff) ?? {};
  const oids = (all?.commits ?? []).map(({ oid }) => oid);
  return {
    left,
    older: oids
      .slice(0, Math.max(oids.indexOf(right), 0))
      .slice(-MAX_OLDER_COMMITS)
      .reverse(),
    right,
  };
};

/** Finds the commits the diff compares. The classic page names them, the newer one has to be asked. */
const readCommits = async (
  { pathname }: URL,
  { url }: PullRequest,
  signal: AbortSignal
) => {
  const pull = `${new URL(url).pathname}/show_`;
  const classic =
    // On every view, until its list of files is opened.
    document.querySelector(`[src^="${pull}toc?"]`)?.getAttribute("src") ??
    document.querySelector<HTMLElement>(
      `[data-url^="${pull}partial_comparison?"]`
    )?.dataset.url;
  if (classic) {
    const named = new URL(classic, url).searchParams;
    return {
      left: named.get("sha1") ?? named.get("start_commit_oid") ?? "",
      older: [],
      right: named.get("sha2") ?? named.get("end_commit_oid") ?? "",
    };
  }
  const response = await fetch(pathname, {
    // It has the page's own address, so the back button could show it.
    cache: "no-store",
    headers: { accept: "application/json" },
    redirect: "error",
    signal,
  });
  return findCommits(await response.json());
};

/** Finds the code in GitHub's page for a file. Signed in, it is only in the lines drawn there. */
export const findFile = (html: string) => {
  const page = new DOMParser().parseFromString(html, "text/html");
  const whole: unknown = JSON.parse(
    page.querySelector('script[data-target="react-app.embeddedData"]')
      ?.textContent || "{}"
  ).payload?.["codeViewBlobLayoutRoute.StyledBlob"]?.rawLines;
  const drawn = [...page.querySelectorAll(".react-file-line")].map(
    ({ textContent }) => textContent
  );
  return {
    code: (Array.isArray(whole) ? whole : drawn).map((line) =>
      String(line).replace(LINE_END, "")
    ),
    isCut: !Array.isArray(whole) && drawn.length >= MAX_FILE_LINES,
    /** GitHub draws no lines for a file it shows as a document, such as Markdown. */
    isDrawn: drawn.length > 0,
  };
};

type FileAtCommit = ReturnType<typeof findFile> & {
  isMissing: boolean;
  link: string;
};

interface FileRead {
  controller: AbortController;
  file: Promise<FileAtCommit>;
  forget: () => void;
  waiting: number;
}

/** The files read on this page, or being read. A file never changes at its commit, and GitHub soon turns down a second read. */
const filesRead = new Map<string, FileRead>();

/** Reads a file at a commit, and finds the link that shows its lines. Only a file that was found is kept. */
const startRead = (link: string) => {
  const controller = new AbortController();
  const read = async (shown: string) => {
    const response = await fetch(shown, {
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok && response.status !== 404) {
      throw new Error("GitHub does not say what is in the file");
    }
    return {
      ...findFile(await response.text()),
      isMissing: !response.ok,
      link: shown,
    };
  };
  const findShown = async () => {
    const file = await read(link);
    if (file.isDrawn || file.isMissing) {
      return file;
    }
    return file.code.length > 0
      ? { ...file, link: `${link}?plain=1` }
      : read(`${link}?plain=1`);
  };
  const started: FileRead = {
    controller,
    file: findShown(),
    forget: () => {
      // Another read may have taken its place.
      if (filesRead.get(link) === started) {
        filesRead.delete(link);
      }
    },
    waiting: 0,
  };
  filesRead.set(link, started);
  started.file.then(({ isMissing }) => {
    if (isMissing) {
      started.forget();
    }
  }, started.forget);
  return started;
};

/** Reads a file once for everyone who asks for it. The read stops only when all of them gave up. */
const readFile = async (link: string, signal: AbortSignal) => {
  signal.throwIfAborted();
  const read = filesRead.get(link) ?? startRead(link);
  read.waiting += 1;
  const { promise: stopped, reject } = Promise.withResolvers<never>();
  const giveUp = () => {
    read.waiting -= 1;
    if (read.waiting === 0) {
      read.forget();
      read.controller.abort();
    }
    reject(signal.reason);
  };
  signal.addEventListener("abort", giveUp, { once: true });
  try {
    return await Promise.race([read.file, stopped]);
  } finally {
    signal.removeEventListener("abort", giveUp);
  }
};

/** Reads files one after another and each only once, because GitHub turns down a burst. */
export const createFileReader = (signal: AbortSignal) => {
  const reads = new Map<
    string,
    Promise<Pick<KnownLines, "code" | "isCut"> | null>
  >();
  return (link: string) => {
    const file =
      reads.get(link) ??
      Promise.resolve([...reads.values()].at(-1))
        .then(() =>
          readFile(link, AbortSignal.any([signal, AbortSignal.timeout(15_000)]))
        )
        .then(
          ({ code, isCut, isMissing }) => (isMissing ? null : { code, isCut }),
          () => null
        );
    reads.set(link, file);
    return file;
  };
};

/** Reads the code of lines whose commit was found before. Null when GitHub does not give it. */
export const readLinesAgain = async (
  { link }: Selection,
  exact: Selection[],
  read: ReturnType<typeof createFileReader>
): Promise<KnownLines[] | null> => {
  const files = await Promise.all(
    exact.map((lines) => read(lines.link.split("#", 1)[0] ?? ""))
  );
  const known = splitSides(link).flatMap((lines, index) =>
    files[index] ? { ...lines, ...files[index] } : []
  );
  return known.length === files.length ? known : null;
};

/**
 * Finds the commit the selected lines are at, for each side they are on. Null
 * unless the code the page shows as this starts is the same there: GitHub names
 * the newest commit even when the page still shows an older one.
 */
export const findExactLines = async (
  { file, link }: Selection,
  signal: AbortSignal
): Promise<ExactLines[] | null> => {
  const page = readPage(link);

  const findSide = async (
    { left, older, right }: Commits,
    { code: drawn, ends, side }: KnownLines
  ) => {
    const isOld = side.endsWith("L");
    const path = isOld ? findOldPath(side.slice(0, -1), file) : file;
    for (const commit of (isOld ? [left] : [right, ...older]).filter((oid) =>
      COMMIT.test(oid)
    )) {
      const address = `https://github.com/${page?.owner}/${page?.repo}/blob/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`;
      // biome-ignore lint/performance/noAwaitInLoops: an older commit is only needed when the newer one is not it
      const { code, isCut, link: shown } = await readFile(address, signal);
      const lines = {
        code,
        ends,
        file: path,
        isCut,
        lines: `${describeLines(`#${side}${ends.join(`-${side.at(-1)}`)}`)} at ${commit.slice(0, 7)}`,
        link: `${shown}#${[...new Set(ends)].map((line) => `L${line}`).join("-")}`,
        side,
      };
      if (areDrawn(lines, drawn) && isSameCode(lines, drawn)) {
        return lines;
      }
    }
    return null;
  };

  try {
    // Read before anything is waited for, as a push can change the page meanwhile.
    const shown = readLines(link);
    const commits = page && (await readCommits(new URL(link), page, signal));
    const found =
      commits &&
      (await Promise.all(shown.map((lines) => findSide(commits, lines))));
    return found?.every((lines) => lines !== null) ? found : null;
  } catch {
    return null;
  }
};

/** GitHub's own chat, which opens in the corner on most pages, and beside the code. */
const CHAT =
  '[role="dialog"][aria-label="Copilot chat"], #copilot-chat-docked-content';

/** The same chat when it is only a bar in the corner. */
const SMALL_CHAT = '[role="region"][aria-label="Minimized Copilot chat"]';

/** Finds the shapes of GitHub's own chat. At most one of them is on the screen. */
export const findChats = () =>
  [...document.querySelectorAll(`${CHAT}, ${SMALL_CHAT}`)].map((element) => ({
    element,
    isShown: element.checkVisibility() && element.clientWidth > 0,
    isSmall: element.matches(SMALL_CHAT),
  }));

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
