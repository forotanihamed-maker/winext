import type { AnchorHTMLAttributes } from "react";
import samplePortrait from "../assets/profile/sample-portrait.webp";
import publicPortrait from "../assets/profile/public-portrait.webp";
import avatarPlaceholder from "../assets/profile/avatar-placeholder.webp";
import { openProfile, profileUrl } from "./navigation";
import type { ProfileSection } from "./navigation";
import { useSample } from "./useSample";

export function ProfileLink({ section, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { section: ProfileSection }) {
  return <a {...props} href={profileUrl(section)} aria-haspopup="dialog" onClick={event => {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    openProfile(section);
  }}>{children}</a>;
}

export function Avatar({ jpeg, variant = "menu" }: { jpeg: string; variant?: "menu" | "picker" | "public" }) {
  const portraits = { menu: samplePortrait, picker: avatarPlaceholder, public: publicPortrait };
  const src = jpeg ? "data:image/jpeg;base64," + jpeg : portraits[variant];
  return <span className={"person-avatar" + (!jpeg ? " default-avatar" : "")}><img src={src} alt=""/></span>;
}
export function DrawerIdentity() {
  const account = useSample();
  return <ProfileLink className="profile-identity" section="public" aria-label="مشاهدهٔ پروفایل عمومی">
    <Avatar jpeg={account.avatarJpeg}/><strong dir="auto">{account.displayName}</strong><small>پروفایل آزمایشی</small>
  </ProfileLink>;
}
