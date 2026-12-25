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
  /** Whether they are all in one draft, and wait for nothing more. */
  isDrafted: boolean;
  questions: Question[];
}

export type QuestionChange =
  | { type: "clear" | "editAgain" }
  | { exact: Selection[]; id: string; type: "prove" }
  | { question: Question; type: "add" | "edit" }
  | { id: string; type: "remove" };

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

/** Puts questions in one message. The first `exactCount` link to their commit, when it is known. */
const buildMessage = (
  questions: Pick<Question, "about" | "exact" | "text">[],
  exactCount: number
) => {
  const parts = questions.map(({ about, exact, text }, index) => ({
    lines: (index < exactCount && exact) || [about],
    text,
  }));
  const [only] = parts;
  return only && parts.length === 1
    ? buildQuestion(only.lines, only.text)
    : `${parts.length} questions about this pull request.\n\n${parts
        .map(
          ({ lines, text }, index) =>
            `${index + 1}. ${nameLines(lines)}\n${text.trim()}`
        )
        .join("\n\n")}`;
};

/** Drafts questions in one message. When it gets too long, the last ones link to the pull request instead. */
export const buildDraft = (questions: Question[]) =>
  [questions.length, ...[...questions.keys()].reverse()]
    .map((exactCount) => buildMessage(questions, exactCount))
    .find(({ length }) => length <= MAX_MESSAGE_LENGTH) ??
  buildMessage(questions, 0);

/** The questions still to be drafted. */
export const getWaiting = ({ isDrafted, questions }: QuestionList) =>
  isDrafted ? [] : questions;

/** Counts the characters left for a question about these lines in one draft with the others. */
export const getRoom = (others: Question[], about: Selection) =>
  Math.max(
    MAX_MESSAGE_LENGTH -
      buildMessage([...others, { about, text: "" }], 0).length,
    0
  );

/** Whether the list has hardly room for one more question. */
export const isFull = (waiting: Question[], about: Selection) =>
  waiting.length > 0 && getRoom(waiting, about) < MIN_ROOM;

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
  const kept = old ? list.questions : getWaiting(list);
  const next = {
    ...question,
    // The commit may be found while the question is being changed.
    exact: question.exact ?? old?.exact,
    text: question.text.trim(),
  };
  return next.text.length >
    getRoom(
      kept.filter(({ id }) => id !== next.id),
      next.about
    )
    ? list
    : {
        isDrafted: false,
        questions: old
          ? kept.map((other) => (other === old ? next : other))
          : [...kept, next].sort(compareQuestions),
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
      return {
        ...list,
        questions: list.questions.filter(({ id }) => id !== change.id),
      };
    case "editAgain":
      return { ...list, isDrafted: false };
    default:
      // Another tab may have started a new list meanwhile.
      return list.isDrafted ? NO_QUESTIONS : list;
  }
};
