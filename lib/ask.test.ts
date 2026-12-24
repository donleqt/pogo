import { expect, it as test } from "vitest";
import { buildQuestion } from "./ask";

test("names the lines, links to them and ends with the question as typed", () => {
  expect(
    buildQuestion(
      [
        {
          file: "routes/$&/{link}.tsx",
          lines: "lines 3-5",
          link: "https://github.com/octo-org/hello-world/pull/123/files#diff-0aR3-R5",
        },
      ],
      "\nWhy keep {url}?\n$& is odd  "
    )
  ).toBe(
    "About routes/$&/{link}.tsx, lines 3-5: https://github.com/octo-org/hello-world/pull/123/files#diff-0aR3-R5\n\nWhy keep {url}?\n$& is odd"
  );
});

test("names both ends when each has a commit of its own", () => {
  expect(
    buildQuestion(
      [
        { file: "a.ts", lines: "old line 4 at 1b44f5a", link: "https://a" },
        { file: "b.ts", lines: "line 5 at 1c2acd3", link: "https://b" },
      ],
      "Why?"
    )
  ).toBe(
    "About a.ts, old line 4 at 1b44f5a: https://a to b.ts, line 5 at 1c2acd3: https://b\n\nWhy?"
  );
});
