import test from "node:test";
import assert from "node:assert/strict";
import { isoBirthDate, jalaliDate } from "../../web/src/account/calendar.ts";
test("Persian birthday handles both digit sets, leap days and future dates", () => {
  const today = new Date("2025-03-21T12:00:00Z");
  assert.equal(isoBirthDate("۱۳۸۰/۰۱/۱۵", today), "2001-04-04");
  assert.equal(isoBirthDate("١٤٠٣/١٢/٣٠", today), "2025-03-20");
  assert.equal(isoBirthDate("۱۴۰۲/۱۲/۳۰", today), null);
  assert.equal(isoBirthDate("۱۴۰۴/۰۱/۰۲", today), null);
  assert.equal(jalaliDate(new Date("2001-04-04T00:00:00Z")), "1380/01/15");
});
