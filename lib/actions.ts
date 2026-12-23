import { storage } from "wxt/utils/storage";
import type { PullRequest } from "./page-context";

export interface Action {
  appliesTo: PullRequest["kind"];
  label: string;
  /** `{url}` becomes the address of the page. */
  message: string;
}

export const storedActions = storage.defineItem<Action[]>("local:actions", {
  fallback: [
    {
      appliesTo: "pull-request",
      label: "Babysit",
      message: "Babysit this pull request until it is ready to merge: {url}",
    },
  ],
});

export const getActions = async (page: PullRequest | null) =>
  (await storedActions.getValue()).filter(
    ({ appliesTo }) => appliesTo === page?.kind
  );

export const buildMessage = (action: Action, page: PullRequest) =>
  action.message.replaceAll("{url}", page.url);
