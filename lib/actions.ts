import { storage } from "wxt/utils/storage";
import type { PullRequest } from "./page-context";

export interface Action {
  appliesTo: PullRequest["kind"];
  /** Names the action. No two actions in a list share one. */
  label: string;
  /** `{url}` becomes the address of the page. */
  message: string;
}

/**
 * The defaults show until the user saves a change. From then on the list is
 * theirs: a new default never appears in it, and restoring the defaults clears
 * it, which brings every new one in.
 */
export const storedActions = storage.defineItem<Action[]>("local:actions", {
  fallback: [
    {
      appliesTo: "pull-request",
      label: "Babysit",
      message: "Babysit this pull request until it is ready to merge: {url}",
    },
    {
      appliesTo: "pull-request",
      label: "Catch up",
      message: "Catch me up on this pull request: {url}",
    },
    {
      appliesTo: "pull-request",
      label: "Handle my comments",
      message: "Handle the open review comments on this pull request: {url}",
    },
    {
      appliesTo: "pull-request",
      label: "Improve evidence",
      message:
        "Improve the evidence on this pull request so a reviewer can see the change working: {url}",
    },
  ],
});

export const getActions = async (page: PullRequest | null) =>
  (await storedActions.getValue()).filter(
    ({ appliesTo }) => appliesTo === page?.kind
  );

export const buildMessage = (action: Action, page: PullRequest) =>
  action.message.replaceAll("{url}", page.url);
