import { createRoot } from "react-dom/client";
import { IconSymbols } from "../components/Icon";
import "../styles/base.css";
import { HelpLayer } from "./HelpLayer";

document.body.classList.add("help-embedded");
createRoot(document.getElementById("root")!).render(<><IconSymbols /><HelpLayer embedded /></>);
