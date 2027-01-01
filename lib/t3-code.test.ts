import { expect, test } from "vitest";
import type { Question, QuestionList } from "./question-list";
import { buildDraft } from "./question-list";
import { findQuestions, getStatus, readInvite } from "./t3-code";

const PR = "https://github.com/octo-org/hello-world/pull/123";
const BLOB = `https://github.com/octo-org/hello-world/blob/${"d".repeat(40)}`;
const DRAFTED_AT = Date.parse("2026-01-02T10:00:00.000Z");

const buildQuestion = (id: string, line: number, isExact = true): Question => ({
  about: {
    file: "src/a.ts",
    lines: `line ${line}`,
    link: `${PR}/files#diff-0aR${line}`,
  },
  exact: isExact
    ? [
        {
          file: "src/a.ts",
          lines: `lines ${line} to ${line + 2} at ddddddd`,
          link: `${BLOB}/src/a.ts#L${line}-L${line + 2}`,
        },
      ]
    : undefined,
  id,
  position: line,
  text: `Why ${id}?`,
});

const buildList = (...questions: Question[]): QuestionList => ({
  draftedAt: DRAFTED_AT,
  isDrafted: true,
  questions,
});

const say = (run: number, text: string) => ({
  item: {
    runId: `run-${run}`,
    startedAt: null,
    text,
    type: "assistant_message",
  },
});

const ask = (run: number, text: string, changes: object = {}) => ({
  item: {
    createdBy: "user",
    runId: `run-${run}`,
    startedAt: `2026-01-02T10:0${run}:00.000Z`,
    text,
    type: "user_message",
    ...changes,
  },
});

test.each([
  ["ABCDEFGH2345", "http://127.0.0.1:3773"],
  [" ABCDEFGH2345\n", "http://127.0.0.1:3773"],
  ["http://127.0.0.1:4000/pair#token=ABCDEFGH2345", "http://127.0.0.1:4000"],
  ["http://localhost:4000/pair?token=ABCDEFGH2345", "http://localhost:4000"],
])("takes %j from this computer", (invite, origin) => {
  expect(readInvite(invite)).toEqual({ code: "ABCDEFGH2345", origin });
});

test.each([
  "http://192.168.1.20:3773/pair#token=ABCDEFGH2345",
  "http://127.0.0.1.example.com/pair#token=ABCDEFGH2345",
  "http://localhost@example.com/pair#token=ABCDEFGH2345",
  "http://[::1]:3773/pair#token=ABCDEFGH2345",
  "https://127.0.0.1:3773/pair#token=ABCDEFGH2345",
  "https://app.t3.codes/pair?host=http://127.0.0.1:3773#token=ABCDEFGH2345",
])("refuses %j, which is not on this computer", (invite) => {
  expect(readInvite(invite)).toBe("wrongComputer");
});

test.each(["", "hello", "abcdefgh2345", PR, "http://127.0.0.1:3773/pair"])(
  "refuses %j, which has no code",
  (invite) => {
    expect(readInvite(invite)).toBe("wrongCode");
  }
);

test.each([
  ["links to the pull request", false],
  ["links to the commit", true],
])("finds the last reply to a draft with %s", (_, isExact) => {
  const questions = [
    buildQuestion("one", 8, isExact),
    buildQuestion("two", 20, isExact),
  ];
  expect(
    findQuestions(
      [
        ask(1, buildDraft({ questions })),
        say(1, "Let me look."),
        say(1, "Because."),
        ask(2, "Thanks!"),
        say(2, "You are welcome."),
      ],
      buildList(...questions)
    )
  ).toMatchObject({ reply: "Because.", runId: "run-1" });
});

test("finds a draft the user edited before sending", () => {
  const questions = [buildQuestion("one", 8), buildQuestion("two", 20)];
  expect(
    findQuestions(
      [
        ask(1, `Short please. ${BLOB}/src/a.ts#L20-L22, and why?`),
        say(1, "Because."),
      ],
      buildList(...questions)
    )
  ).toMatchObject({ reply: "Because." });
});

test("follows the newest message when a question is drafted again", () => {
  const questions = [buildQuestion("one", 8)];
  expect(
    findQuestions(
      [
        ask(1, buildDraft({ questions })),
        say(1, "Old answer."),
        ask(2, buildDraft({ questions })),
      ],
      buildList(...questions)
    )
  ).toMatchObject({ reply: undefined, runId: "run-2" });
});

test("ignores messages that do not have the drafted questions", () => {
  const questions = [buildQuestion("one", 1, false)];
  const draft = buildDraft({ questions });
  expect(
    findQuestions(
      [
        // Sent before this draft, by another agent, and about line 10.
        ask(1, draft, { startedAt: "2026-01-02T09:59:59.000Z" }),
        ask(2, draft, { createdBy: "agent" }),
        ask(3, `${PR}/files#diff-0aR10`),
        say(3, draft),
      ],
      buildList(...questions)
    )
  ).toBeNull();
});

const wake = (run: number) => ({
  item: { runId: `run-${run}`, startedAt: null, type: "notification" },
});

const LIST = buildList(buildQuestion("one", 8));
const DRAFT = buildDraft(LIST);

test("takes the answer from the runs T3 Code woke the agent for", () => {
  expect(
    findQuestions(
      [
        ask(1, DRAFT),
        say(1, "I am looking into it."),
        wake(2),
        say(2, "Because."),
        // Another agent's message, not part of the answer.
        ask(3, "Status?", { createdBy: "agent" }),
        wake(3),
        say(3, "All green."),
      ],
      LIST
    )
  ).toMatchObject({ isMovedOn: false, lastRunId: "run-2", reply: "Because." });
});

test("ends the answer at the user's next message", () => {
  expect(
    findQuestions(
      [
        ask(1, DRAFT),
        say(1, "Because."),
        ask(2, "Now the docs."),
        wake(3),
        say(3, "Docs done."),
      ],
      LIST
    )
  ).toMatchObject({ isMovedOn: true, lastRunId: "run-1", reply: "Because." });
});

test("keeps the answer when a wake-up says nothing", () => {
  expect(
    findQuestions([ask(1, DRAFT), say(1, "Because."), wake(2)], LIST)
  ).toMatchObject({ lastRunId: "run-2", reply: "Because." });
});

test.each([
  ["queued", null, "working"],
  ["running", null, "working"],
  ["running", { blocking: false }, "working"],
  ["running", { blocking: true }, "needsYou"],
  ["waiting", {}, "needsYou"],
  ["completed", null, "done"],
  // A card or a question that stays after the turn.
  ["completed", { kind: "user_input" }, "needsYou"],
  ["completed", { kind: "auth_refresh" }, "done"],
  ["failed", null, "stopped"],
  ["interrupted", null, "stopped"],
  ["cancelled", null, "stopped"],
])("calls a %s run with the request %j %s", (run, request, status) => {
  expect(getStatus(run, { pendingRuntimeRequest: request })).toBe(status);
});

test.each([
  ["completed", { kind: "subagent" }, "waiting"],
  ["completed", { kind: "background_task" }, "waiting"],
  ["completed", { awaited: true, kind: "monitor" }, "waiting"],
  // A dev server and its watchdog.
  ["completed", { kind: "command" }, "done"],
  ["completed", { kind: "monitor" }, "done"],
  ["completed", { kind: "command", needsUserAction: true }, "needsYou"],
  ["failed", { kind: "subagent" }, "stopped"],
  ["interrupted", { kind: "subagent" }, "stopped"],
])("calls a %s run with the task %j %s", (run, task, status) => {
  expect(
    getStatus(run, {
      pendingBackgroundTasks: [task],
      pendingRuntimeRequest: null,
    })
  ).toBe(status);
});
