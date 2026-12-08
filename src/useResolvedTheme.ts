import { useSyncExternalStore } from "react";
import { useEditor } from "./store/editorStore";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const prefersDark = () => window.matchMedia(DARK_QUERY).matches;

/** The diagram's theme setting, with "auto" resolved from prefers-color-scheme. */
export function useResolvedTheme(): "light" | "dark" {
  const setting = useEditor((s) => s.history.present.settings.theme);
  const dark = useSyncExternalStore(subscribe, prefersDark);
  if (setting !== "auto") return setting;
  return dark ? "dark" : "light";
}
