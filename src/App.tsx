import { useLayoutEffect } from "react";
import { NodeLayer } from "./canvas/NodeLayer";
import { Viewport } from "./canvas/Viewport";
import { useResolvedTheme } from "./useResolvedTheme";

export default function App() {
  const theme = useResolvedTheme();
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <Viewport>
      <NodeLayer />
    </Viewport>
  );
}
