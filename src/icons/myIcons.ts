import type { CommandCtx } from "../core/commands";
import type { Size } from "../core/geometry";
import { newId, type Diagram, type UserIcon } from "../core/model";
import { staticSvgIcon } from "./adapters/staticSvg";
import { allIcons, footprintOf, getIcon, registerIcons, unregisterIcon } from "./registry";
import type { IconDefinition } from "./types";

export const USER_ICON_PREFIX = "user/";

const staticIconCache = new WeakMap<UserIcon, IconDefinition>();

/** Stable `IconDefinition` per `UserIcon` object reference, avoiding needless figure remounts. */
function cachedStaticSvgIcon(u: UserIcon): IconDefinition {
  const existing = staticIconCache.get(u);
  if (existing) return existing;
  const created = staticSvgIcon(u);
  staticIconCache.set(u, created);
  return created;
}

export function userIconId(id: string): string {
  return `${USER_ICON_PREFIX}${id}`;
}

export function parseUserIconId(iconId: string): string | null {
  return iconId.startsWith(USER_ICON_PREFIX) ? iconId.slice(USER_ICON_PREFIX.length) : null;
}

/**
 * Reconciles the `"user"` pack in the icon registry with `icons` (My icons).
 * Leaves built-in Hairline and Schloopy icons untouched.
 */
export function syncMyIconsToRegistry(icons: UserIcon[]): void {
  const nextIds = new Set(icons.map((u) => userIconId(u.id)));
  for (const existing of allIcons()) {
    if (existing.pack === "user" && !nextIds.has(existing.id)) {
      unregisterIcon(existing.id);
    }
  }
  if (icons.length > 0) {
    registerIcons(icons.map(cachedStaticSvgIcon));
  }
}

/**
 * Spec §8 conflict rule when opening a file carrying embedded `userIcons`:
 * - Same id with same `svgDataUrl` → nothing to add.
 * - Missing id → offered for adding under the same id.
 * - Same id with different `svgDataUrl` → copy is offered under a new id, recorded in `idMap`.
 */
export function mergeFileIcons(
  mine: UserIcon[],
  fromFile: UserIcon[],
): { add: UserIcon[]; idMap: Record<string, string> } {
  const byId = new Map<string, UserIcon>(mine.map((u) => [u.id, u]));
  const usedIds = new Set<string>(byId.keys());
  const add: UserIcon[] = [];
  const idMap: Record<string, string> = {};

  for (const incoming of fromFile) {
    const existing = byId.get(incoming.id);
    if (existing && existing.svgDataUrl === incoming.svgDataUrl) {
      continue;
    }

    if (!existing) {
      const copy: UserIcon = {
        ...incoming,
        footprint: { ...incoming.footprint },
        calibration: { ...incoming.calibration },
      };
      add.push(copy);
      byId.set(copy.id, copy);
      usedIds.add(copy.id);
      continue;
    }

    let freshId = newId();
    while (usedIds.has(freshId)) {
      freshId = newId();
    }
    const copy: UserIcon = {
      ...incoming,
      id: freshId,
      footprint: { ...incoming.footprint },
      calibration: { ...incoming.calibration },
    };
    add.push(copy);
    idMap[incoming.id] = freshId;
    byId.set(freshId, copy);
    usedIds.add(freshId);
  }

  return { add, idMap };
}

/** Finds an embedded `UserIcon` in `d.userIcons` matching `iconId` (`user/<id>`). */
export function findEmbeddedUserIcon(
  d: Pick<Diagram, "userIcons">,
  iconId: string,
): UserIcon | undefined {
  const rawId = parseUserIconId(iconId);
  if (rawId === null) return undefined;
  return d.userIcons.find((u) => u.id === rawId);
}

/**
 * Resolves an `IconDefinition` embedded-first: checks `d.userIcons` first for `user/<id>`
 * icons, then falls back to the icon registry (My icons and built-in packs).
 */
export function resolveDiagramIcon(
  d: Pick<Diagram, "userIcons">,
  iconId: string,
): IconDefinition | undefined {
  const embedded = findEmbeddedUserIcon(d, iconId);
  if (embedded) return cachedStaticSvgIcon(embedded);
  return getIcon(iconId);
}

/** Embedded-first footprint lookup: checks `d.userIcons` before the icon registry. */
export function diagramFootprintOf(d: Pick<Diagram, "userIcons">, iconId: string): Size {
  const embedded = findEmbeddedUserIcon(d, iconId);
  if (embedded) return embedded.footprint;
  return footprintOf(iconId);
}

/** Builds a `CommandCtx` whose footprint lookups respect `d.userIcons` first. */
export function diagramCommandCtx(d: Pick<Diagram, "userIcons">): CommandCtx {
  return { footprintOf: (iconId) => diagramFootprintOf(d, iconId) };
}
