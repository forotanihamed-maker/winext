import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { ProfileDrawer } from "./profile/ProfileDrawer";
import { ProfileLayer } from "./profile/ProfileLayer";
import { HelpLayer } from "./help/HelpLayer";
import { IconSymbols } from "./components/Icon";
import AccountEntry from "./account/AccountView";
import DuelView from "./duels/DuelView";
const destination = new URLSearchParams(location.search).get("view") ?? "";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <IconSymbols />
    {destination==="duels" ? <DuelView/> : ["account","profile","sample"].includes(destination) ? <AccountEntry destination={destination} /> : <App />}
    <ProfileDrawer />
    <HelpLayer />
    <ProfileLayer />
  </StrictMode>,
);
