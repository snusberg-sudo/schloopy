import { useLayoutEffect } from "react";
import "./App.css";
import { NodeLayer } from "./canvas/NodeLayer";
import { useUndoKeys } from "./canvas/useUndoKeys";
import { Viewport } from "./canvas/Viewport";
import { LibraryPanel } from "./ui/LibraryPanel";
import { useResolvedTheme } from "./useResolvedTheme";

export default function App() {
  const theme = useResolvedTheme();
  useUndoKeys();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <div className="app">
      <Viewport>
        <NodeLayer />
      </Viewport>
      <LibraryPanel />
    </div>
  );
}
