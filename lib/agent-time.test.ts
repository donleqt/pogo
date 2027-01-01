import { describe, expect, it } from "vitest";
import { nameTime } from "./agent-time";

const NOW = Date.parse("2026-01-10T12:00:00Z");
const MINUTE = 60_000;

describe("nameTime", () => {
  it.each([
    ["working", 0, ""],
    ["working", 3.9, "3 min"],
    ["waiting", 0, ""],
    ["waiting", 4, "4 min"],
    ["done", 0.5, "just now"],
    ["done", 4, "4 min ago"],
    ["stopped", 125, "2 hr ago"],
    ["done", 1440, "1 day ago"],
    ["done", 3 * 1440, "3 days ago"],
    // The clock can be set back meanwhile.
    ["done", -5, "just now"],
    ["needsYou", 20, ""],
  ] as const)("says for %s after %d minutes: %s", (status, minutes, text) => {
    expect(nameTime({ since: NOW - minutes * MINUTE, status }, NOW)).toBe(text);
  });

  it("says nothing when T3 Code did not say when", () => {
    expect(nameTime({ status: "done" }, NOW)).toBe("");
  });
});
