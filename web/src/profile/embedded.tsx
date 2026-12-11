import { createRoot } from "react-dom/client";
import { IconSymbols } from "../components/Icon";
import { HelpLayer } from "../help/HelpLayer";
import "../styles/base.css";
import { ProfileLayer } from "./ProfileLayer";
import { ProfileMenu, ProfileMenuHeader } from "./ProfileMenu";

createRoot(document.getElementById("root")!).render(<>
  <IconSymbols/>
  <main className="person-native-menu" dir="rtl" aria-label="منوی پروفایل">
    <ProfileMenuHeader close={() => location.assign("/")}/><ProfileMenu/>
  </main>
  <ProfileLayer embedded/><HelpLayer embedded/>
</>);
