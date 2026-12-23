import { browser } from "wxt/browser";
import { storage } from "wxt/utils/storage";
import type { PullRequest } from "./page-context";

const LINKS = {
  browser: "https://app.t3.codes/new",
  // Chrome closes the tab by itself once the app has the link.
  desktop: "t3code://new",
};

/** T3 Code refuses a link with a longer message. */
export const MAX_MESSAGE_LENGTH = 8000;

export type OpenIn = keyof typeof LINKS;

/** Where threads open. */
export const storedOpenIn = storage.defineItem<OpenIn>("local:openIn", {
  fallback: "browser",
});

/** Opens the thread that owns the pull request with the message drafted, not sent. An empty message drafts nothing. */
export const sendToThread = async (
  { number, owner, repo }: PullRequest,
  message: string
) =>
  browser.tabs.create({
    url: `${LINKS[await storedOpenIn.getValue()]}?pr=${owner}/${repo}/${number}${message && `&prompt=${encodeURIComponent(message)}`}`,
  });
