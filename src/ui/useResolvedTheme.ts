import { useSyncExternalStore } from "react";
import { useEditor } from "../store/editorStore";

const DARK_QUERY = "(prefers-color-scheme: dark)";

let cachedMatchMedia: typeof window.matchMedia | undefined;
let cachedQuery: MediaQueryList | null = null;

function darkMediaQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  if (window.matchMedia !== cachedMatchMedia) {
    cachedMatchMedia = window.matchMedia;
    cachedQuery = window.matchMedia(DARK_QUERY);
  }
  return cachedQuery;
}

function subscribe(onChange: () => void): () => void {
  const query = darkMediaQuery();
  if (!query) return () => {};
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const prefersDark = (): boolean => darkMediaQuery()?.matches ?? false;

/** The diagram's theme setting, with "auto" resolved from prefers-color-scheme. */
export function useResolvedTheme(): "light" | "dark" {
  const setting = useEditor((s) => s.history.present.settings.theme);
  const dark = useSyncExternalStore(subscribe, prefersDark);
  if (setting !== "auto") return setting;
  return dark ? "dark" : "light";
}
