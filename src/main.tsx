import { installFigureClock } from "./canvas/figureClock";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans-condensed/400.css";
import "@fontsource/ibm-plex-sans-condensed/500.css";
import App from "./App";
import { installDevHook } from "./devHook";
import { PACKAGE_ICONS } from "./icons/packageManifest";
import { registerIcons } from "./icons/registry";
import "./styles/tokens.css";

// Before anything can load the Hairline package: its shared frame loop must go through the gate.
installFigureClock();
registerIcons(PACKAGE_ICONS);
if (import.meta.env.DEV) installDevHook();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
