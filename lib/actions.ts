import { storage } from "wxt/utils/storage";
import type { PullRequest } from "./page-context";

export interface Action {
  appliesTo: PullRequest["kind"];
  /** Names the action. No two actions in a list share one. */
  label: string;
  /**
   * `{url}` becomes the address of the page. `{file}`, `{lines}` and `{link}`
   * become the lines selected in the diff. An action that uses one of those
   * three shows only when lines are selected. `{question}` becomes what the user
   * types in the popup. An empty message opens the thread and drafts nothing.
   */
  message: string;
}

const PLACEHOLDER = /\{(?<name>url|file|lines|link|question)\}/gu;
const SELECTION_PLACEHOLDER = /\{(?:file|lines|link)\}/u;

export const asksQuestion = ({ message }: Action) =>
  message.includes("{question}");

export const namesSelection = ({ message }: Action) =>
  SELECTION_PLACEHOLDER.test(message);

/**
 * The defaults show until the user saves a change. From then on the list is
 * theirs: a new default never appears in it, and restoring the defaults clears
 * it, which brings every new one in. To get one without losing the list, the
 * user adds it by hand, so a default uses nothing a saved action cannot.
 */
export const storedActions = storage.defineItem<Action[]>("local:actions", {
  fallback: [
    {
      appliesTo: "pull-request",
      label: "Ask about these lines",
      message: "About {file}, {lines}: {link}\n\n{question}",
    },
    {
      appliesTo: "pull-request",
      label: "Babysit",
      message: "Babysit this pull request until it is ready to merge: {url}",
    },
    { appliesTo: "pull-request", label: "Open thread", message: "" },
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
    (action) =>
      action.appliesTo === page?.kind &&
      (page.selection || !namesSelection(action))
  );

export const buildMessage = (
  action: Action,
  page: PullRequest,
  question = ""
) =>
  action.message.replace(
    PLACEHOLDER,
    (placeholder, name: "file" | "lines" | "link" | "question" | "url") =>
      ({ ...page.selection, question, url: page.url })[name] ?? placeholder
  );
