import { useLayoutEffect } from "react";
import "./App.css";
import { ConnectorLayer } from "./canvas/ConnectorLayer";
import { NodeLayer } from "./canvas/NodeLayer";
import { TextLayer } from "./canvas/TextLayer";
import { Viewport } from "./canvas/Viewport";
import { ZoneLayer } from "./canvas/ZoneLayer";
import { LibraryPanel } from "./ui/LibraryPanel";
import { useShortcuts } from "./ui/useShortcuts";
import { useResolvedTheme } from "./useResolvedTheme";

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
      <LibraryPanel />
    </div>
  );
}
