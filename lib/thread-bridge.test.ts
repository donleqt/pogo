import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import type { PullRequest } from "./page-context";
import { sendToThread } from "./thread-bridge";

const pullRequest: PullRequest = {
  host: "github",
  kind: "pull-request",
  number: 123,
  owner: "octo-org",
  repo: "hello-world",
  url: "https://github.com/octo-org/hello-world/pull/123",
};

// Playwright covers the desktop app: the in-memory browser cannot update the current tab.
describe("thread bridge", () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it("drafts the whole message in a new tab", async () => {
    const message = "$fix #1 & #2: 100% + déjà vu?\nhttps://example.com/?a=b";
    const tab = await sendToThread(pullRequest, message);
    const { origin, pathname, searchParams } = new URL(tab?.url ?? "");

    expect(origin + pathname).toBe("https://app.t3.codes/new");
    expect(Object.fromEntries(searchParams)).toEqual({
      pr: "octo-org/hello-world/123",
      prompt: message,
    });
  });

  it("drafts nothing when the message is empty", async () => {
    expect((await sendToThread(pullRequest, ""))?.url).toBe(
      "https://app.t3.codes/new?pr=octo-org/hello-world/123"
    );
  });
});
