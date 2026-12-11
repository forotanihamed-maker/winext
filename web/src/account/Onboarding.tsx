import { useState } from "react";
import brand from "../../../mobile/assets/onboarding/brand.webp";
import phone from "../../../mobile/assets/onboarding/phone.webp";
import code from "../../../mobile/assets/onboarding/code.webp";
import profile from "../../../mobile/assets/onboarding/profile.webp";
import camera from "../../../mobile/assets/onboarding/camera.webp";
import { openProfileMenu } from "../profile/navigation";
import { digits } from "./calendar";

export type Stage = "phone" | "code" | "profile";
const art = { phone, code, profile };
export function OnboardingHeader({ stage, guestMenu }: { stage: Stage; guestMenu: boolean }) {
  const active = { phone: 1, code: 2, profile: 3 }[stage];
  const logo = <img className="onboard-brand" src={brand} alt="WINEXT.app" />;
  return (
    <header className="onboard-header">
      {guestMenu ? <button className="onboard-menu-trigger" type="button" aria-label="منوی پروفایل" title="منوی پروفایل" aria-haspopup="dialog"
        onClick={event => { event.currentTarget.focus({ preventScroll: true }); openProfileMenu(); }}>{logo}</button> : logo}
      <ol className="onboard-steps" dir="ltr" aria-label="مراحل ورود">
        {["شماره موبایل", "تأیید شماره", "تکمیل پروفایل"].map(
          (label, index) => (
            <li
              key={label}
              aria-current={index + 1 === active ? "step" : undefined}
              aria-label={label}
            >
              {index + 1}
            </li>
          ),
        )}
      </ol>
      <img className="onboard-hero" src={art[stage]} alt="" />
    </header>
  );
}
export function OtpField({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [caret, setCaret] = useState(0);
  return (
    <div className="otp-line" dir="ltr">
      <div className="otp-cells" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={i === Math.min(caret, 5) ? "current" : ""}>
            {value[i] || "–"}
          </span>
        ))}
      </div>
      <input
        aria-label="کد تأیید"
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9]{6}"
        required
        value={value}
        onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
        onChange={(e) => {
          const next = digits(e.target.value).replace(/\D/g, "").slice(0, 6);
          onChange(next);
          setCaret(next.length);
        }}
      />
    </div>
  );
}
export function PhotoField({
  value,
  disabled,
  onPick,
}: {
  value: string;
  disabled: boolean;
  onPick: (file: File) => void;
}) {
  return (
    <fieldset className="photo-field">
      <legend>تصویر پروفایل</legend>
      <label className="photo-picker">
        <img
          className={value ? "portrait" : "camera"}
          alt=""
          src={value ? "data:image/jpeg;base64," + value : camera}
        />
        <span>{value ? "تغییر عکس" : "اضافه کردن عکس"}</span>
        <input
          type="file"
          accept="image/*"
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onPick(file);
          }}
        />
      </label>
    </fieldset>
  );
}
