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

  it("offers Babysit on a pull request before anything is stored", async () => {
    const [action, ...others] = await getActions(pullRequest);

    expect(others).toEqual([]);
    expect(action?.label).toBe("Babysit");
    expect(action && buildMessage(action, pullRequest)).toBe(
      "Babysit this pull request until it is ready to merge: https://github.com/octo-org/hello-world/pull/123"
    );
  });

  it("offers nothing on any other page", async () => {
    expect(await getActions(null)).toEqual([]);
  });

  it("offers the stored actions in order", async () => {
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
});
