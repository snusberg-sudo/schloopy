import { useLayoutEffect } from "react";
import "./App.css";
import { ConnectorLayer } from "./canvas/ConnectorLayer";
import { NodeLayer } from "./canvas/NodeLayer";
import { TextLayer } from "./canvas/TextLayer";
import { Viewport } from "./canvas/Viewport";
import { ZoneLayer } from "./canvas/ZoneLayer";
import { Inspector } from "./ui/Inspector";
import { LibraryPanel } from "./ui/LibraryPanel";
import { NodePopover } from "./ui/NodePopover";
import { Toolbar } from "./ui/Toolbar";
import { useResolvedTheme } from "./ui/useResolvedTheme";
import { useShortcuts } from "./ui/useShortcuts";
import { ZoomControl } from "./ui/ZoomControl";

export default function App() {
  const theme = useResolvedTheme();
  useShortcuts();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <div className="app">
      <Viewport>
        <ZoneLayer />
        <ConnectorLayer />
        <NodeLayer />
        <TextLayer />
      </Viewport>
      <Toolbar />
      <LibraryPanel />
      <Inspector />
      <ZoomControl />
      <NodePopover />
    </div>
  );
}
