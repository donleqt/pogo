import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { buildMessage, getActions, storedActions } from "./actions";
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

  it("drops saved actions that used the selected lines or a typed question, once", async () => {
    const [review, note, rebase] = [
      { appliesTo: "pull-request", label: "Review", message: "/review {url}" },
      {
        appliesTo: "pull-request",
        label: "Note",
        message: "{url}: {question}",
      },
      { appliesTo: "pull-request", label: "Rebase", message: "{keep} it" },
    ];
    await fakeBrowser.storage.local.set({
      actions: [
        review,
        ...["{file}", "{lines}", "{link}"].map((message) => ({
          appliesTo: "pull-request",
          label: message,
          message,
        })),
        note,
        rebase,
      ],
    });
    await storedActions.migrate();
    expect(await storedActions.getValue()).toEqual([review, rebase]);

    await fakeBrowser.storage.local.set({ actions: [note] });
    await storedActions.migrate();
    expect(await storedActions.getValue()).toEqual([note]);
  });
});
