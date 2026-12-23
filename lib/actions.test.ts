import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import {
  asksQuestion,
  buildMessage,
  getActions,
  storedActions,
} from "./actions";
import type { PullRequest } from "./page-context";

const pullRequest: PullRequest = {
  host: "github",
  kind: "pull-request",
  number: 123,
  owner: "octo-org",
  repo: "hello-world",
  url: "https://github.com/octo-org/hello-world/pull/123",
};

describe("actions", () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it("offers the defaults before anything is stored", async () => {
    const actions = await getActions(pullRequest);

    expect(
      actions.map((action) => [action.label, buildMessage(action, pullRequest)])
    ).toEqual([
      ["Open thread", ""],
      [
        "Babysit",
        "Babysit this pull request until it is ready to merge: https://github.com/octo-org/hello-world/pull/123",
      ],
      [
        "Catch up",
        "Catch me up on this pull request: https://github.com/octo-org/hello-world/pull/123",
      ],
      [
        "Handle my comments",
        "Handle the open review comments on this pull request: https://github.com/octo-org/hello-world/pull/123",
      ],
      [
        "Improve evidence",
        "Improve the evidence on this pull request so a reviewer can see the change working: https://github.com/octo-org/hello-world/pull/123",
      ],
    ]);
  });

  it("asks about the selected lines first", async () => {
    const page = {
      ...pullRequest,
      selection: {
        file: "routes/$&/{link}.tsx",
        lines: "lines 3-5",
        link: "https://github.com/octo-org/hello-world/pull/123/files#diff-0aR3-R5",
      },
    };
    const [ask, next] = await getActions(page);

    expect(ask && buildMessage(ask, page)).toBe(
      "About routes/$&/{link}.tsx, lines 3-5: https://github.com/octo-org/hello-world/pull/123/files#diff-0aR3-R5\n\n"
    );
    expect(ask && buildMessage(ask, page, "Why {url}, not $&?")).toBe(
      "About routes/$&/{link}.tsx, lines 3-5: https://github.com/octo-org/hello-world/pull/123/files#diff-0aR3-R5\n\nWhy {url}, not $&?"
    );
    expect(next?.label).toBe("Open thread");
  });

  it("offers a question about the whole pull request without selected lines", async () => {
    await storedActions.setValue([
      { appliesTo: "pull-request", label: "Rebase", message: "Rebase it" },
      {
        appliesTo: "pull-request",
        label: "Note",
        message: "On {url}: {question}",
      },
    ]);

    expect(
      (await getActions(pullRequest)).map((action) => [
        asksQuestion(action),
        buildMessage(action, pullRequest, "ship it"),
      ])
    ).toEqual([
      [false, "Rebase it"],
      [true, "On https://github.com/octo-org/hello-world/pull/123: ship it"],
    ]);
  });

  it("offers nothing on any other page", async () => {
    expect(await getActions(null)).toEqual([]);
  });

  it("offers only the stored actions, in order", async () => {
    await storedActions.setValue([
      { appliesTo: "pull-request", label: "Review", message: "/review {url}" },
      { appliesTo: "pull-request", label: "Rebase", message: "Rebase it" },
    ]);

    expect(
      (await getActions(pullRequest)).map((action) => [
        action.label,
        buildMessage(action, pullRequest),
      ])
    ).toEqual([
      ["Review", "/review https://github.com/octo-org/hello-world/pull/123"],
      ["Rebase", "Rebase it"],
    ]);
  });

  it("keeps an emptied list empty", async () => {
    await storedActions.setValue([]);

    expect(await getActions(pullRequest)).toEqual([]);
  });
});
