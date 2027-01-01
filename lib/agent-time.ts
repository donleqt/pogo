import type { Agent } from "./t3-code";

const MINUTE = 60_000;

/** From the longest, each with its length in minutes. */
const UNITS = [
  { minutes: 1440, unit: "day" },
  { minutes: 60, unit: "hour" },
  { minutes: 1, unit: "minute" },
];

/** Says how long the agent works or waits, or how long ago it was done. Empty when that is not known, or says nothing. */
export const nameTime = (
  { since, status }: Pick<Agent, "since" | "status">,
  now: number
) => {
  if (since === undefined || status === "needsYou") {
    return "";
  }
  const isGoing = status === "working" || status === "waiting";
  const passed = (now - since) / MINUTE;
  const longest = UNITS.find(({ minutes }) => passed >= minutes);
  if (!longest) {
    return isGoing ? "" : "just now";
  }
  const time = new Intl.NumberFormat("en", {
    style: "unit",
    unit: longest.unit,
    unitDisplay: "short",
  }).format(Math.floor(passed / longest.minutes));
  return isGoing ? time : `${time} ago`;
};
