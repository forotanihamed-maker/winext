import { createRoot } from "react-dom/client";
import "../index.css";
import { IconSymbols } from "../components/Icon";
import { HelpLayer } from "../help/HelpLayer";
import { ProfileLayer } from "../profile/ProfileLayer";
import { ProfileDrawer } from "../profile/ProfileDrawer";
import App from "../App";
createRoot(document.getElementById("root")!).render(
  <>
    <IconSymbols />
    <App />
    <ProfileDrawer />
    <ProfileLayer embedded />
    <HelpLayer embedded />
  </>
);
