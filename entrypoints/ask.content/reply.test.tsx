import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Reply } from "./reply";

test("keeps the start of a reply that opens with a rule", () => {
  expect(
    renderToStaticMarkup(
      <Reply>
        {"---\n\nRisk: cannot be undone.\n\n---\n\nReady to merge."}
      </Reply>
    )
  ).toContain("Risk: cannot be undone.");
});
