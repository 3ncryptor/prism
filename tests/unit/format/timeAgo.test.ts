import { timeAgo } from "@/lib/format/timeAgo";

const NOW = new Date("2027-03-10T12:00:00Z");
const DAY = 24 * 3600;

it.each([
  [-5, "just now"],
  [59, "just now"],
  [60, "1 minute ago"],
  [3 * 3600 + 5, "3 hours ago"],
  [21 * DAY, "3 weeks ago"],
  [400 * DAY, "1 year ago"],
])("%d seconds is %s", (seconds, expected) => {
  expect(timeAgo(new Date(NOW.getTime() - seconds * 1000), NOW)).toBe(expected);
});
