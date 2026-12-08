import { useLayoutEffect } from "react";
import { Viewport } from "./canvas/Viewport";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export default function App() {
  useLayoutEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    applyTheme(query.matches);
    const onChange = (e: MediaQueryListEvent) => applyTheme(e.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return <Viewport />;
}
