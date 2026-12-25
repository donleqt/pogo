import { describe, expect, it } from "vitest";
import type { Question, QuestionList } from "./question-list";
import {
  buildDraft,
  buildQuestion,
  changeList,
  getLeftover,
  getNoteRoom,
  getRoom,
  getWaiting,
  isFull,
  NO_QUESTIONS,
} from "./question-list";
import { MAX_MESSAGE_LENGTH } from "./thread-bridge";

const FILES = "https://github.com/octo-org/hello-world/pull/123/files";
const COMMIT = "https://github.com/octo-org/hello-world/blob/1c2acd3";

const build = (
  id: string,
  {
    file = "src/cart.ts",
    text = `Why ${id}?`,
    ...rest
  }: Partial<Question> & { file?: string } = {}
): Question => ({
  about: { file, lines: "line 42", link: `${FILES}#diff-${id}R42` },
  id,
  position: 42,
  text,
  ...rest,
});

const getExact = (id: string) => [
  {
    file: "src/cart.ts",
    lines: "line 42 at 1c2acd3",
    link: `${COMMIT}/${id}#L42`,
  },
];

const addAll = (questions: Question[], list = NO_QUESTIONS) =>
  questions.reduce<QuestionList>(
    (all, question) => changeList(all, { question, type: "add" }),
    list
  );

const draftAll = (list: QuestionList): QuestionList => ({
  ...list,
  draftedAt: 1,
  draftedNote: list.note ?? "",
  isDrafted: true,
});

const getIds = ({ questions }: QuestionList) => questions.map(({ id }) => id);

describe("buildQuestion", () => {
  it("names the lines, links to them and ends with the question as typed", () => {
    expect(
      buildQuestion(
        [
          {
            file: "routes/$&/{link}.tsx",
            lines: "lines 3-5",
            link: `${FILES}#diff-0aR3-R5`,
          },
        ],
        "\nWhy keep {url}?\n$& is odd  "
      )
    ).toBe(
      `About routes/$&/{link}.tsx, lines 3-5: ${FILES}#diff-0aR3-R5\n\nWhy keep {url}?\n$& is odd`
    );
  });

  it("names both ends when each has a commit of its own", () => {
    expect(
      buildQuestion(
        [
          { file: "a.ts", lines: "old line 4 at 1b44f5a", link: "https://a" },
          { file: "b.ts", lines: "line 5 at 1c2acd3", link: "https://b" },
        ],
        "Why?"
      )
    ).toBe(
      "About a.ts, old line 4 at 1b44f5a: https://a to b.ts, line 5 at 1c2acd3: https://b\n\nWhy?"
    );
  });
});

describe("buildDraft", () => {
  it("drafts one question as it does without a list", () => {
    const question = build("a", { exact: getExact("a") });
    expect(buildDraft({ questions: [question] })).toBe(
      buildQuestion(getExact("a"), question.text)
    );
  });

  it("numbers several, each at its commit or on the pull request", () => {
    expect(
      buildDraft({
        questions: [
          build("a", { exact: getExact("a"), text: "Why null here?" }),
          build("b", { text: "Two\nlines?" }),
          build("c", {
            exact: [
              {
                file: "a.ts",
                lines: "old line 4 at 1b44f5a",
                link: "https://a",
              },
              { file: "b.ts", lines: "line 5 at 1c2acd3", link: "https://b" },
            ],
          }),
        ],
      })
    ).toBe(`3 questions about this pull request.

1. src/cart.ts, line 42 at 1c2acd3: ${COMMIT}/a#L42
Why null here?

2. src/cart.ts, line 42: ${FILES}#diff-bR42
Two
lines?

3. a.ts, old line 4 at 1b44f5a: https://a to b.ts, line 5 at 1c2acd3: https://b
Why c?`);
  });

  it("ends with the note, after one question or several", () => {
    const note = " Keep it short.\nThanks ";
    const [first, second] = [build("a"), build("b")];
    expect(buildDraft({ note, questions: [first] })).toBe(
      `${buildDraft({ questions: [first] })}\n\nKeep it short.\nThanks`
    );
    expect(buildDraft({ note, questions: [first, second] })).toBe(
      `${buildDraft({ questions: [first, second] })}\n\nKeep it short.\nThanks`
    );
    expect(buildDraft({ note: " \n", questions: [first] })).toBe(
      buildDraft({ questions: [first] })
    );
  });

  it("gives up exact links from the end, and only as many as it has to", () => {
    const exact = [
      { file: "a.ts", lines: "line 1", link: `https://${"x".repeat(300)}` },
    ];
    const first = build("a", { exact });
    const last = build("b", { exact });
    const fill = (left: number) => ({
      ...last,
      text: "y".repeat(getRoom({ questions: [first] }, last.about) - left),
    });
    const count = (draft: string) => draft.split("x".repeat(300)).length - 1;
    expect(count(buildDraft({ questions: [first, fill(600)] }))).toBe(2);
    expect(count(buildDraft({ questions: [first, fill(300)] }))).toBe(1);
    expect(count(buildDraft({ questions: [first, fill(0)] }))).toBe(0);
    expect(buildDraft({ questions: [first, fill(0)] })).toHaveLength(
      MAX_MESSAGE_LENGTH
    );
  });
});

describe("the room in one draft", () => {
  it("goes down with each question, to nothing", () => {
    const first = build("a");
    const { about } = build("b");
    const alone = getRoom(NO_QUESTIONS, about);
    const shared = getRoom({ questions: [first] }, about);
    expect(shared).toBeLessThan(alone - first.text.length);
    expect(
      getRoom({ questions: [build("a", { text: "y".repeat(alone) })] }, about)
    ).toBe(0);
  });

  it("is full when hardly any is left, but never for the first question", () => {
    const { about } = build("b");
    const waitFor = (left: number) => [
      build("a", {
        text: "y".repeat(
          getRoom({ questions: [build("a", { text: "" })] }, about) - left
        ),
      }),
    ];
    expect(isFull(NO_QUESTIONS, about)).toBe(false);
    expect(isFull({ questions: waitFor(50) }, about)).toBe(false);
    expect(isFull({ questions: waitFor(49) }, about)).toBe(true);
  });
});

describe("the room for the note", () => {
  it("ends where one draft does", () => {
    const list = addAll([build("a"), build("b")]);
    const note = "y".repeat(getNoteRoom(list.questions));
    const full = changeList(list, { note, type: "note" });
    expect(buildDraft(full)).toHaveLength(MAX_MESSAGE_LENGTH);
    expect(isFull(full, build("c").about)).toBe(true);
    expect(changeList(full, { question: build("c"), type: "add" })).toBe(full);
    // As when another tab added a question while the user typed.
    expect(changeList(list, { note: `${note}y`, type: "note" })).toBe(list);
  });
});

describe("changeList", () => {
  it("keeps the order of the diff: file, then line", () => {
    const list = addAll([
      build("d", { file: "src/b.ts", position: 1 }),
      build("c", { position: 100 }),
      build("b", { position: 9.000_004 }),
      build("a", { position: 9 }),
    ]);
    expect(getIds(list)).toEqual(["d", "a", "b", "c"]);
  });

  it("changes the text of a question, and keeps its place and commit", () => {
    const list = addAll([build("a"), build("b")]);
    const proven = changeList(list, {
      exact: getExact("a"),
      id: "a",
      type: "prove",
    });
    const saved = changeList(proven, {
      question: build("a", { text: " Why now? " }),
      type: "edit",
    });
    expect(getIds(saved)).toEqual(["a", "b"]);
    expect(saved.questions[0]).toMatchObject({
      exact: getExact("a"),
      text: "Why now?",
    });
  });

  it("does not take a question that no longer fits, as when two tabs add one", () => {
    const { about } = build("a");
    const long = build("a", { text: "y".repeat(getRoom(NO_QUESTIONS, about)) });
    const list = addAll([long]);
    expect(getIds(list)).toEqual(["a"]);
    expect(changeList(list, { question: build("b"), type: "add" })).toBe(list);
  });

  it("does not bring back a removed question once its commit is found, or another tab saves it", () => {
    const list = changeList(addAll([build("a"), build("b")]), {
      id: "a",
      type: "remove",
    });
    expect(changeList(list, { question: build("a"), type: "edit" })).toBe(list);
    expect(
      getIds(changeList(list, { exact: getExact("a"), id: "a", type: "prove" }))
    ).toEqual(["b"]);
  });

  it("starts a new list with the next question after a draft", () => {
    const drafted = { ...addAll([build("a"), build("b")]), isDrafted: true };
    expect(getWaiting(drafted)).toEqual(NO_QUESTIONS);
    const next = addAll([build("c")], drafted);
    expect(getIds(next)).toEqual(["c"]);
    expect(next.isDrafted).toBe(false);
  });

  it("keeps the note until a new list starts, also without questions", () => {
    const list = changeList(addAll([build("a")]), {
      note: "Be short",
      type: "note",
    });
    expect(addAll([build("b")], list).note).toBe("Be short");
    expect(changeList(list, { id: "a", type: "remove" })).toEqual({
      isDrafted: false,
      note: "Be short",
      questions: [],
    });
    const drafted = draftAll(list);
    expect(changeList(drafted, { type: "editAgain" }).note).toBe("Be short");
    expect(addAll([build("b")], drafted).note).toBeUndefined();
    expect(changeList(drafted, { draftedAt: 1, type: "clear" })).toEqual(
      NO_QUESTIONS
    );
  });

  it.each([
    ["Be short", "Be short", ""],
    ["Be short", "Be short, please", ", please"],
    ["Be short", "Be", ""],
    ["Be short", "In Dutch", "In Dutch"],
    ["", "In Dutch", "In Dutch"],
    // From before Pogo kept what is in the draft.
    [undefined, "In Dutch", ""],
  ])(
    "after a draft with %j, keeps of %j only %j",
    (draftedNote, note, rest) => {
      const drafted = { ...draftAll(addAll([build("a")])), draftedNote, note };
      expect(getLeftover(drafted)).toBe(rest);
      expect(addAll([build("b")], drafted).note ?? "").toBe(rest);
      expect(
        changeList(drafted, { draftedAt: 1, type: "clear" }).note ?? ""
      ).toBe(rest);
    }
  );

  it("keeps a drafted question that another tab removes too late", () => {
    const drafted = draftAll(addAll([build("a")]));
    expect(changeList(drafted, { id: "a", type: "remove" })).toBe(drafted);
  });

  it("can be edited again after a draft", () => {
    const drafted = { ...addAll([build("a"), build("b")]), isDrafted: true };
    const list = changeList(drafted, { type: "editAgain" });
    expect(getIds(list)).toEqual(["a", "b"]);
    expect(getWaiting(list)).toBe(list);
  });

  it("is cleared only by who saw this draft", () => {
    const list = addAll([build("a")]);
    expect(changeList(list, { draftedAt: undefined, type: "clear" })).toBe(
      list
    );
    const drafted = draftAll(list);
    expect(changeList(drafted, { draftedAt: 0, type: "clear" })).toBe(drafted);
    expect(changeList(drafted, { draftedAt: 1, type: "clear" })).toEqual(
      NO_QUESTIONS
    );
  });
});
