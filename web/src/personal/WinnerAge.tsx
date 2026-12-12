import { useEffect, useState } from "react";
import { accountApi, hasAccountSession, type Profile } from "../account/api";
import { ageOnDay, isoCalendarDate } from "../account/calendar";
import { Icon } from "../components/Icon";
import { faNumber } from "../lib/preview";
import { useSample } from "../profile/useSample";
import { readSample } from "../profile/sample";

export function WinnerAge({ today }: { today: string }) {
  const sample = useSample();
  // undefined keeps the offline profile available; null is an online account without a birthday.
  const [onlineBirth, setOnlineBirth] = useState<string | null | undefined>();
  useEffect(() => {
    if (!hasAccountSession()) return;
    let active = true;
    void accountApi<Profile>("/me").then(profile => {
      if (active) setOnlineBirth(profile.birthDate);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const birth = onlineBirth === undefined ? (readSample() ? isoCalendarDate(sample.birthDate) : null) : onlineBirth;
  const age = birth && ageOnDay(birth, today);
  return <div className="planner-date winner-age" aria-label="سن کاربر">
    <Icon name="user"/><div><strong>{age ? faNumber.format(age.years) : "—"}</strong>
      <span>{age ? <>سال<br/>{faNumber.format(age.days)} روز</> : "تاریخ تولد ثبت نشده"}</span></div>
  </div>;
}
