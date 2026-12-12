import test from "node:test";
import assert from "node:assert/strict";
import { ageOnDay, isoBirthDate, jalaliDate } from "../../web/src/account/calendar.ts";
test("Persian birthday handles both digit sets, leap days and future dates", () => {
  const today = new Date("2025-03-21T12:00:00Z");
  assert.equal(isoBirthDate("۱۳۸۰/۰۱/۱۵", today), "2001-04-04");
  assert.equal(isoBirthDate("١٤٠٣/١٢/٣٠", today), "2025-03-20");
  assert.equal(isoBirthDate("۱۴۰۲/۱۲/۳۰", today), null);
  assert.equal(isoBirthDate("۱۴۰۴/۰۱/۰۲", today), null);
  assert.equal(jalaliDate(new Date("2001-04-04T00:00:00Z")), "1380/01/15");
});

test("Winner age counts Persian birthdays and whole civil days, including Esfand 30", () => {
  const birth = isoBirthDate("۱۳۸۰/۰۱/۱۵");
  const anniversary = isoBirthDate("۱۴۰۴/۰۱/۱۵");
  assert.deepEqual(ageOnDay(birth, anniversary), {years:24, days:0});
  assert.deepEqual(ageOnDay(birth, "2025-04-05"), {years:24, days:1});
  assert.equal(ageOnDay(birth, "2025-04-03").years, 23);
  assert.equal(ageOnDay(birth, "2000-01-01"), null);
  const leapBirthday = isoBirthDate("۱۳۹۹/۱۲/۳۰");
  assert.deepEqual(ageOnDay(leapBirthday, isoBirthDate("۱۴۰۲/۱۲/۲۹")), {years:3, days:0});
  assert.deepEqual(ageOnDay(leapBirthday, isoBirthDate("۱۴۰۳/۰۱/۰۱")), {years:3, days:1});
  assert.deepEqual(ageOnDay(leapBirthday, isoBirthDate("۱۴۰۳/۱۲/۳۰")), {years:4, days:0});
});
