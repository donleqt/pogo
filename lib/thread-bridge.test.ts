import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import type { PullRequest } from "./page-context";
import { sendToThread, storedOpenIn } from "./thread-bridge";

const pullRequest: PullRequest = {
  host: "github",
  kind: "pull-request",
  number: 123,
  owner: "octo-org",
  repo: "hello-world",
  url: "https://github.com/octo-org/hello-world/pull/123",
};

describe("thread bridge", () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it("opens the browser until the user picks the desktop app", async () => {
    expect((await sendToThread(pullRequest, "Hi")).url).toBe(
      "https://app.t3.codes/new?pr=octo-org/hello-world/123&prompt=Hi"
    );

    await storedOpenIn.setValue("desktop");

    expect((await sendToThread(pullRequest, "Hi")).url).toBe(
      "t3code://new?pr=octo-org/hello-world/123&prompt=Hi"
    );
  });

  it.each(["browser", "desktop"] as const)(
    "drafts the whole message in the %s",
    async (openIn) => {
      await storedOpenIn.setValue(openIn);
      const message = "$fix #1 & #2: 100% + déjà vu?\nhttps://example.com/?a=b";
      const { url } = await sendToThread(pullRequest, message);

      expect(Object.fromEntries(new URL(url ?? "").searchParams)).toEqual({
        pr: "octo-org/hello-world/123",
        prompt: message,
      });
    }
  );

  it.each([
    ["browser", "https://app.t3.codes/new?pr=octo-org/hello-world/123"],
    ["desktop", "t3code://new?pr=octo-org/hello-world/123"],
  ] as const)(
    "drafts nothing in the %s when the message is empty",
    async (openIn, link) => {
      await storedOpenIn.setValue(openIn);

      expect((await sendToThread(pullRequest, "")).url).toBe(link);
    }
  );
});
