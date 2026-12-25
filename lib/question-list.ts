import type { Selection } from "./page-context";
import { MAX_MESSAGE_LENGTH } from "./thread-bridge";

/** A question that waits in the browser. It has no code in it. */
export interface Question {
  about: Selection;
  /** The same lines at their commit, with a link for each side they are on. Only once the page proved it. */
  exact?: Selection[] | undefined;
  id: string;
  /** The new line it is at, or the one before it. Old and new lines have numbers of their own, so those alone give no order. */
  position: number;
  text: string;
}

/** The questions about one pull request, in the order of its diff. */
export interface QuestionList {
  /** When they were drafted, in milliseconds since 1970. An answer from before that is to something else. */
  draftedAt?: number | undefined;
  /** The note that is in the draft. The user can type on while it opens. */
  draftedNote?: string | undefined;
  /** Whether they are all in one draft, and wait for nothing more. */
  isDrafted: boolean;
  /** What the user adds for all of them. It ends the message. */
  note?: string | undefined;
  questions: Question[];
}

/** What goes in one message. */
type Draft = Pick<QuestionList, "note" | "questions">;

export type QuestionChange =
  | { draftedAt: number | undefined; type: "clear" }
  | { type: "editAgain" }
  | { exact: Selection[]; id: string; type: "prove" }
  | { question: Question; type: "add" | "edit" }
  | { id: string; type: "remove" }
  | { note: string; type: "note" };

export const NO_QUESTIONS: QuestionList = { isDrafted: false, questions: [] };

/** A question that has to be shorter than this is not worth a place on the list. */
const MIN_ROOM = 50;

const nameLines = (about: Selection[]) =>
  about
    .map(({ file, lines, link }) => `${file}, ${lines}: ${link}`)
    .join(" to ");

/** Names the lines and links to them, or to both ends when those have a link each. The code itself never goes in. */
export const buildQuestion = (about: Selection[], question: string) =>
  `About ${nameLines(about)}\n\n${question.trim()}`;

/** Puts questions in one message, and the note under them. The first `exactCount` link to their commit, when it is known. */
const buildMessage = (
  {
    note = "",
    questions,
  }: Pick<Draft, "note"> & {
    questions: Pick<Question, "about" | "exact" | "text">[];
  },
  exactCount: number
) => {
  const parts = questions.map(({ about, exact, text }, index) => ({
    lines: (index < exactCount && exact) || [about],
    text,
  }));
  const [only] = parts;
  return `${
    only && parts.length === 1
      ? buildQuestion(only.lines, only.text)
      : `${parts.length} questions about this pull request.\n\n${parts
          .map(
            ({ lines, text }, index) =>
              `${index + 1}. ${nameLines(lines)}\n${text.trim()}`
          )
          .join("\n\n")}`
  }${note.trim() && `\n\n${note.trim()}`}`;
};

/** Drafts questions in one message. When it gets too long, the last ones link to the pull request instead. */
export const buildDraft = (draft: Draft) =>
  [draft.questions.length, ...[...draft.questions.keys()].reverse()]
    .map((exactCount) => buildMessage(draft, exactCount))
    .find(({ length }) => length <= MAX_MESSAGE_LENGTH) ??
  buildMessage(draft, 0);

/** What the user typed for all questions that is not in the draft. Nothing when Pogo did not keep what is in it. */
export const getLeftover = ({
  draftedNote,
  isDrafted,
  note = "",
}: QuestionList) => {
  if (!isDrafted || draftedNote === undefined) {
    return "";
  }
  if (note.startsWith(draftedNote)) {
    return note.slice(draftedNote.length).trim();
  }
  return draftedNote.includes(note.trim()) ? "" : note.trim();
};

/** What is still to be drafted. After a draft, that is only what it left out. */
export const getWaiting = (list: QuestionList): QuestionList =>
  list.isDrafted
    ? { ...NO_QUESTIONS, note: getLeftover(list) || undefined }
    : list;

/** Counts the characters left for a question about these lines in one draft with the rest. */
export const getRoom = ({ note, questions }: Draft, about: Selection) =>
  Math.max(
    MAX_MESSAGE_LENGTH -
      buildMessage({ note, questions: [...questions, { about, text: "" }] }, 0)
        .length,
    0
  );

/** Counts the characters a note can have in one draft with these questions. */
export const getNoteRoom = (questions: Question[]) =>
  Math.max(
    MAX_MESSAGE_LENGTH - buildMessage({ note: "-", questions }, 0).length + 1,
    0
  );

/** Whether what waits leaves hardly any room for one more question. */
export const isFull = (waiting: Draft, about: Selection) =>
  Boolean(waiting.questions.length || waiting.note) &&
  getRoom(waiting, about) < MIN_ROOM;

/** Sorts by file, then by place in it. GitHub shows files by their path. */
const compareQuestions = (a: Question, b: Question) => {
  if (a.about.file !== b.about.file) {
    return a.about.file < b.about.file ? -1 : 1;
  }
  return a.position - b.position;
};

/** Adds a question, or puts it in the place of the one it changes. The list stays as it is when that one is gone, or when one draft cannot hold them all. */
const putQuestion = (
  list: QuestionList,
  { question, type }: Extract<QuestionChange, { question: Question }>
): QuestionList => {
  const old = list.questions.find(({ id }) => id === question.id);
  // Another tab may have removed it meanwhile.
  if (type === "edit" && !old) {
    return list;
  }
  const { note, questions } = old ? list : getWaiting(list);
  const next = {
    ...question,
    // The commit may be found while the question is being changed.
    exact: question.exact ?? old?.exact,
    text: question.text.trim(),
  };
  return next.text.length >
    getRoom(
      { note, questions: questions.filter(({ id }) => id !== next.id) },
      next.about
    )
    ? list
    : {
        isDrafted: false,
        note,
        questions: old
          ? questions.map((other) => (other === old ? next : other))
          : [...questions, next].sort(compareQuestions),
      };
};

export const changeList = (
  list: QuestionList,
  change: QuestionChange
): QuestionList => {
  switch (change.type) {
    case "add":
    case "edit":
      return putQuestion(list, change);
    case "prove":
      return {
        ...list,
        questions: list.questions.map((question) =>
          question.id === change.id
            ? { ...question, exact: change.exact }
            : question
        ),
      };
    case "remove":
      // Another tab may have drafted it meanwhile.
      return list.isDrafted
        ? list
        : {
            ...list,
            questions: list.questions.filter(({ id }) => id !== change.id),
          };
    case "note":
      // Another tab may have added a question meanwhile.
      return change.note.trim().length > getNoteRoom(list.questions)
        ? list
        : { ...list, note: change.note };
    case "editAgain":
      return { ...list, isDrafted: false };
    default:
      // Another tab may have started a new list meanwhile, or drafted one.
      return list.isDrafted && list.draftedAt === change.draftedAt
        ? getWaiting(list)
        : list;
  }
};
