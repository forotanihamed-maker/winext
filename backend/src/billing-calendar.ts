import { quotaPeriod } from "./membership-policy.ts";

const dayMs = 86_400_000;
const persianDay = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {timeZone:"UTC", day:"numeric"});

// Noon UTC represents the same civil date in Tehran. Stepping from the first of
// a month via day 33 always lands inside the next Persian month, including Esfand.
function nextMonthStart(first: number) {
  const inside = first + 32 * dayMs;
  return inside - (Number(persianDay.format(inside)) - 1) * dayMs;
}

export function subscriptionCalendarDays(startsAt: Date, months: number) {
  if (!Number.isInteger(months) || months < 1 || months > 12) throw new RangeError("Invalid subscription term");
  const today = Date.parse(quotaPeriod(startsAt).day + "T12:00:00Z");
  const day = Number(persianDay.format(today));
  let first = today - (day - 1) * dayMs;
  for (let i = 0; i < months; i++) first = nextMonthStart(first);
  const lastDay = (nextMonthStart(first) - first) / dayMs;
  return (first - today) / dayMs + Math.min(day, lastDay) - 1;
}
