import { browser } from "wxt/browser";

export interface PullRequest {
  host: "github";
  kind: "pull-request";
  number: number;
  owner: string;
  repo: string;
  url: string;
}

/** Lists the pull requests that wait for the signed-in user's review. */
export const REVIEW_REQUESTS = "https://github.com/pulls/review-requested";

const PULL_REQUEST =
  /^https:\/\/github\.com\/(?<owner>[\w.-]+)\/(?<repo>[\w.-]+)\/pull\/(?<number>[1-9]\d*)(?=[/?#]|$)/u;

export const readPage = (address = ""): PullRequest | null => {
  const match = PULL_REQUEST.exec(address);
  const { number, owner, repo } = match?.groups ?? {};
  return match && number && owner && repo
    ? {
        host: "github",
        kind: "pull-request",
        number: Number(number),
        owner,
        repo,
        url: match[0],
      }
    : null;
};

export const getCurrentPage = async () => {
  const [tab] = await browser.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  return readPage(tab?.url);
};
