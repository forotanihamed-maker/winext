import { Icon } from "../components/Icon";
import { HelpLink } from "../help/HelpLink";
import { DrawerIdentity, ProfileLink } from "./ProfileLink";

export function ProfileMenuHeader({ close }: { close: () => void }) {
  return <header className="profile-menu-head" dir="ltr">
    <button className="icon-button" type="button" aria-label="بستن" onClick={close}><Icon name="menu"/></button>
    <span className="profile-wordmark" lang="en">WIN<span>EXT</span><small>.app</small></span>
    <span className="profile-menu-rank" aria-hidden="true"><Icon name="rank"/></span>
  </header>;
}
export function ProfileMenu() {
  return <nav aria-label="مسیرهای منو" className="profile-menu">
    <DrawerIdentity/>
    <ProfileLink className="sheet-row" section="growth"><Icon name="growth"/>مسیر رشد</ProfileLink>
    <ProfileLink className="sheet-row" section="developers"><Icon name="people"/>توسعه‌دهندگان</ProfileLink>
    <ProfileLink className="sheet-row" section="details"><Icon name="document"/>اطلاعات حساب</ProfileLink>
    <ProfileLink className="sheet-row" section="support"><Icon name="headphones"/>پشتیبانی</ProfileLink>
    <ProfileLink className="sheet-row" section="invite"><Icon name="user-plus"/>دعوت</ProfileLink>
    <HelpLink section="tutorial" className="sheet-row"><Icon name="cap"/>آموزش برنامه</HelpLink>
    <HelpLink section="about" className="sheet-row"><Icon name="info"/>درباره ما</HelpLink>
  </nav>;
}
