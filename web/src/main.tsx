import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import AccountView from "./account/AccountView";
import DuelView from "./duels/DuelView";
const destination = new URLSearchParams(location.search).get("view") ?? "";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {destination==="duels" ? <DuelView/> : ["account","profile","sample"].includes(destination) ? <AccountView destination={destination} /> : <App />}
  </StrictMode>,
);
