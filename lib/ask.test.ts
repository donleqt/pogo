import { expect, it as test } from "vitest";
import { buildQuestion } from "./ask";

test("names the lines, links to them and ends with the question as typed", () => {
  expect(
    buildQuestion(
      {
        file: "routes/$&/{link}.tsx",
        lines: "lines 3-5",
        link: "https://github.com/octo-org/hello-world/pull/123/files#diff-0aR3-R5",
      },
      "\nWhy keep {url}?\n$& is odd  "
    )
  ).toBe(
    "About routes/$&/{link}.tsx, lines 3-5: https://github.com/octo-org/hello-world/pull/123/files#diff-0aR3-R5\n\nWhy keep {url}?\n$& is odd"
  );
});
