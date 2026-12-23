import { expect, test } from "@playwright/test";
import { launchExtension } from "../../test/extension";

test("jumps from a pull request to its thread", async () => {
  const { context, expectPopupClosed, openPopup, tab } =
    await launchExtension();

  await tab.goto("https://github.com/octo-org/hello-world/issues/123");
  const emptyPopup = await openPopup();
  await expect
    .poll(() => emptyPopup("document.body.innerText"))
    .toContain("Nothing to do here");
  const reviews = context.waitForEvent("page");
  await emptyPopup("setTimeout(() => document.querySelector('a').click())");
  const reviewTab = await reviews;
  await expect(reviewTab).toHaveURL(
    "https://github.com/pulls/review-requested"
  );
  await expectPopupClosed();
  await reviewTab.close();

  await tab.goto("https://github.com/octo-org/hello-world/pull/123/files");
  const popup = await openPopup();
  await expect
    .poll(() =>
      popup(
        "[...document.querySelectorAll('button')].map((button) => button.innerText || button.ariaLabel).join()"
      )
    )
    .toBe("Settings,Babysit,Catch up,Handle my comments,Improve evidence");

  const opened = context.waitForEvent("page");
  await popup("document.querySelectorAll('button')[1].click()");
  await expect(await opened).toHaveURL(
    "https://app.t3.codes/new?pr=octo-org/hello-world/123&prompt=Babysit%20this%20pull%20request%20until%20it%20is%20ready%20to%20merge%3A%20https%3A%2F%2Fgithub.com%2Focto-org%2Fhello-world%2Fpull%2F123"
  );

  await context.close();
});
