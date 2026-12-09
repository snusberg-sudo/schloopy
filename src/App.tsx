import { useEffect, useLayoutEffect } from "react";
import "./App.css";
import { ConnectorLayer } from "./canvas/ConnectorLayer";
import { NodeLayer } from "./canvas/NodeLayer";
import { TextLayer } from "./canvas/TextLayer";
import { Viewport } from "./canvas/Viewport";
import { ZoneLayer } from "./canvas/ZoneLayer";
import { startPersistence } from "./persistence/persistenceStore";
import { DiagramList } from "./ui/DiagramList";
import { ExportDialog } from "./ui/ExportDialog";
import { Inspector } from "./ui/Inspector";
import { LibraryPanel } from "./ui/LibraryPanel";
import { NodePopover } from "./ui/NodePopover";
import { StorageBanner } from "./ui/StorageBanner";
import { ToastContainer } from "./ui/Toast";
import { Toolbar } from "./ui/Toolbar";
import { useResolvedTheme } from "./ui/useResolvedTheme";
import { useShortcuts } from "./ui/useShortcuts";
import { ZoomControl } from "./ui/ZoomControl";

export default function App() {
  const theme = useResolvedTheme();
  useShortcuts();
  useEffect(() => startPersistence(), []);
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
      <StorageBanner />
      <LibraryPanel />
      <DiagramList />
      <Inspector />
      <ZoomControl />
      <NodePopover />
      <ExportDialog />
      <ToastContainer />
    </div>
  );
}
