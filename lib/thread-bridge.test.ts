import { expect, it as test } from "vitest";
import { sendToThread } from "./thread-bridge";

test("opens the pull request's thread with the whole message drafted", async () => {
  const message = "$fix #1 & #2: 100% + déjà vu?\nhttps://example.com/?a=b";
  const tab = await sendToThread(
    {
      host: "github",
      kind: "pull-request",
      number: 123,
      owner: "octo-org",
      repo: "hello-world",
      url: "https://github.com/octo-org/hello-world/pull/123",
    },
    message
  );
  const link = new URL(tab.url ?? "");

  expect(link.origin + link.pathname).toBe("https://app.t3.codes/new");
  expect(Object.fromEntries(link.searchParams)).toEqual({
    pr: "octo-org/hello-world/123",
    prompt: message,
  });
});
