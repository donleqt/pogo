import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { buildAnswer } from "../test/github";
import { refreshReviewCount } from "./review-count";

// Playwright covers the switch and the alarm. The in-memory browser has no
// permissions, so `access` says whether the count is on.
describe("refreshReviewCount", () => {
  let access = true;

  beforeEach(() => {
    fakeBrowser.reset();
    access = true;
    vi.spyOn(fakeBrowser.permissions, "contains").mockImplementation(() =>
      Promise.resolve(access)
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("clears the last number when GitHub cannot be reached", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(Response.json(buildAnswer({ result_count: 7 })))
    );
    expect(await refreshReviewCount()).toBe("7");
    expect(await fakeBrowser.action.getBadgeText({})).toBe("7");

    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
    expect(await refreshReviewCount()).toBe("");
    expect(await fakeBrowser.action.getBadgeText({})).toBe("");
  });

  it("shows nothing when the count is turned off during the read", async () => {
    vi.stubGlobal("fetch", () => {
      access = false;
      return Promise.resolve(Response.json(buildAnswer({ result_count: 7 })));
    });
    expect(await refreshReviewCount()).toBe("");
    expect(await fakeBrowser.action.getBadgeText({})).toBe("");
  });
});
