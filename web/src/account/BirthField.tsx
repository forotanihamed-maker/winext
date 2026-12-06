import { digits } from "./calendar";

const months = [
  "فروردین",
  "اردیبهشت",
  "خرداد",
  "تیر",
  "مرداد",
  "شهریور",
  "مهر",
  "آبان",
  "آذر",
  "دی",
  "بهمن",
  "اسفند",
];
export function BirthField({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) {
  const [year = "", month = "", day = ""] = value.split("/");
  function update(part: number, entry: string) {
    const fields = [year, month, day];
    fields[part] = entry;
    onChange(fields.join("/"));
  }
  return (
    <fieldset className="birth-field">
      <legend>تاریخ تولد شمسی</legend>
      <div>
        <label>
          سال
          <input
            dir="ltr"
            inputMode="numeric"
            placeholder="۱۳۸۰"
            required
            maxLength={4}
            value={year}
            onChange={(e) => update(0, digits(e.target.value))}
          />
        </label>
        <label>
          ماه
          <select
            aria-label="ماه"
            value={month}
            required
            onChange={(e) => update(1, e.target.value)}
          >
            <option value="">ماه</option>
            {months.map((label, i) => (
              <option key={label} value={String(i + 1).padStart(2, "0")}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          روز
          <select
            aria-label="روز"
            value={day}
            required
            onChange={(e) => update(2, e.target.value)}
          >
            <option value="">روز</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i} value={String(i + 1).padStart(2, "0")}>
                {(i + 1).toLocaleString("fa-IR")}
              </option>
            ))}
          </select>
        </label>
      </div>
    </fieldset>
  );
}
