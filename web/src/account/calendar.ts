const fmt = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "UTC",
});
export function digits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) % 16));
}
export function jalaliDate(date: Date) {
  const values = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, p.value]),
  );
  return [
    values.year,
    values.month.padStart(2, "0"),
    values.day.padStart(2, "0"),
  ].join("/");
}
export function isoCalendarDate(input: string) {
  const parts = digits(input.trim()).match(
    /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/,
  );
  if (!parts) return null;
  const [year, month, day] = parts.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const target = [
    year,
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("/");
  // Search the Gregorian days surrounding this Persian year; verify the exact calendar date.
  let low = Date.UTC(year + 621, 2, 15) / 86400000;
  let high = Date.UTC(year + 622, 2, 25) / 86400000;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const date = new Date(mid * 86400000);
    const key = jalaliDate(date);
    if (key === target)
      return date.toISOString().slice(0, 10);
    if (key < target) low = mid + 1;
    else high = mid - 1;
  }
  return null;
}

export function isoBirthDate(input: string, today = new Date()) {
  const iso = isoCalendarDate(input);
  return iso && new Date(iso) <= today ? iso : null;
}

// Both arguments are civil ISO dates. Compare Persian birthdays, independently of time zones or DST.
export function ageOnDay(birth: string, today: string) {
  if (birth > today) return null;
  const born = jalaliDate(new Date(birth + "T12:00:00Z"));
  const [birthYear, month, day] = born.split("/").map(Number);
  let year = Number(jalaliDate(new Date(today + "T12:00:00Z")).slice(0, 4));
  const anniversary = (y: number) => isoCalendarDate([y, month, day].join("/"))
    ?? (month === 12 && day === 30 ? isoCalendarDate(y + "/12/29") : null);
  let last = anniversary(year);
  if (last && last > today) last = anniversary(--year);
  return last ? { years: year - birthYear, days: (Date.parse(today) - Date.parse(last)) / 86400000 } : null;
}
