import { browser } from "wxt/browser";
import type { PullRequest } from "./page-context";

/** Opens the thread that owns the pull request with the message drafted, not sent. */
export const sendToThread = (
  { number, owner, repo }: PullRequest,
  message: string
) =>
  browser.tabs.create({
    url: `https://app.t3.codes/new?pr=${owner}/${repo}/${number}&prompt=${encodeURIComponent(message)}`,
  });
