import type { Size } from "../core/geometry";
import type { IconDefinition } from "./types";

const PACK_ORDER: IconDefinition["pack"][] = ["hairline", "schloopy", "user"];
const DEFAULT_FOOTPRINT: Size = { w: 2, h: 2 };

const icons = new Map<string, IconDefinition>();
const subscribers = new Set<() => void>();
let version = 0;

function notify(): void {
  version += 1;
  for (const cb of [...subscribers]) cb();
}

/** Adds icons; an id that already exists is replaced. */
export function registerIcons(defs: IconDefinition[]): void {
  for (const def of defs) icons.set(def.id, def);
  notify();
}

export function unregisterIcon(id: string): void {
  icons.delete(id);
  notify();
}

export function getIcon(id: string): IconDefinition | undefined {
  return icons.get(id);
}

/** Every icon, grouped by pack in the order hairline, schloopy, user. */
export function allIcons(): IconDefinition[] {
  const all = [...icons.values()];
  return PACK_ORDER.flatMap((pack) => all.filter((def) => def.pack === pack));
}

/** Case-insensitive match over name and tags; an empty query returns everything. */
export function searchIcons(query: string): IconDefinition[] {
  const q = query.trim().toLowerCase();
  if (q === "") return allIcons();
  return allIcons().filter(
    (def) => def.name.toLowerCase().includes(q) || def.tags.some((tag) => tag.toLowerCase().includes(q)),
  );
}

export function footprintOf(iconId: string): Size {
  return icons.get(iconId)?.footprint ?? DEFAULT_FOOTPRINT;
}

/** Calls cb after every register or unregister; returns the unsubscribe function. */
export function subscribeIcons(cb: () => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

/** Monotonic version incremented on every registry change, for useSyncExternalStore. */
export function getIconsVersion(): number {
  return version;
}
