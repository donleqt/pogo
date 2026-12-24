import { describe, expect, it } from "vitest";
import { buildAnswer } from "../test/github";
import { describeLines, findReviewCount, readPage } from "./page-context";

const pullRequest = {
  host: "github",
  kind: "pull-request",
  number: 123,
  owner: "octo-org",
  repo: "hello.world",
  url: "https://github.com/octo-org/hello.world/pull/123",
};

describe("readPage", () => {
  it.each([
    "https://github.com/octo-org/hello.world/pull/123",
    "https://github.com/octo-org/hello.world/pull/123/",
    "https://github.com/octo-org/hello.world/pull/123/files",
    "https://github.com/octo-org/hello.world/pull/123?diff=split",
    "https://github.com/octo-org/hello.world/pull/123#issuecomment-1",
  ])("reads the pull request from %s", (address) => {
    expect(readPage(address)).toEqual(pullRequest);
  });

  it.each([
    undefined,
    "",
    "not an address",
    "chrome://newtab/",
    "https://github.com/octo-org/hello.world",
    "https://github.com/octo-org/hello.world/pulls",
    "https://github.com/octo-org/hello.world/issues/123",
    "https://github.com/octo-org/hello.world/pull/new/my-branch",
    "https://github.com/octo-org/hello.world/pull/123abc",
    "https://github.com/octo-org/hello.world/pull/0",
    "https://github.com//hello.world/pull/123",
    "https://github.com.example.com/octo-org/hello.world/pull/123",
    "https://example.com/?next=https://github.com/octo-org/hello.world/pull/123",
  ])("finds no pull request in %s", (address) => {
    expect(readPage(address)).toBeNull();
  });
});

describe("describeLines", () => {
  it.each([
    ["R93", "line 93"],
    ["R93-R95", "lines 93-95"],
    ["L7", "old line 7"],
    ["L7-L9", "old lines 7-9"],
    ["L104-R103", "old line 104 to new line 103"],
    ["R103-L104", "line 103 to old line 104"],
  ])("puts %s into words", (lines, words) => {
    expect(
      describeLines(
        `https://github.com/octo-org/hello-world/pull/123/files#diff-0a1b${lines}`
      )
    ).toBe(words);
  });
});

describe("findReviewCount", () => {
  it.each([0, 3, 120])("reads %i", (count) => {
    expect(findReviewCount(buildAnswer({ result_count: count }))).toBe(count);
  });

  it.each([
    ["is signed out", buildAnswer({ logged_in: false, result_count: 0 })],
    ["refuses", { error: "Couldn’t authenticate you" }],
    ["reports an error", buildAnswer({ errors: [{ message: "Timed out" }] })],
    ["hides results", buildAnswer({ protected_org_logins: ["octo-org"] })],
    ["limits results", buildAnswer({ warn_limited_results: true })],
    ["rounds the number", buildAnswer({ result_count: "3K" })],
    ["drops the number", buildAnswer({ result_count: undefined })],
    ["renames the list of errors", buildAnswer({ errors: undefined })],
  ])("finds no number when GitHub %s", (_, answer) => {
    expect(findReviewCount(answer)).toBeNull();
  });
});
