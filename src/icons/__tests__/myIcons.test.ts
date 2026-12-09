import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagram, type UserIcon } from "../../core/model";
import { staticSvgIcon } from "../adapters/staticSvg";
import {
  diagramFootprintOf,
  mergeFileIcons,
  resolveDiagramIcon,
  syncMyIconsToRegistry,
} from "../myIcons";
import { allIcons, getIcon, registerIcons, unregisterIcon } from "../registry";
import type { IconDefinition } from "../types";

const SVG_A = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0Lz48L3N2Zz4=";
const SVG_B = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxjaXJjbGUvPjwvc3ZnPg==";

function makeUserIcon(overrides: Partial<UserIcon> = {}): UserIcon {
  return {
    id: "u1",
    name: "Gateway",
    svgDataUrl: SVG_A,
    footprint: { w: 2, h: 2 },
    calibration: { scale: 1, dx: 0, dy: 0 },
    ...overrides,
  };
}

let savedIcons: IconDefinition[] = [];

beforeEach(() => {
  savedIcons = allIcons();
  for (const icon of savedIcons) unregisterIcon(icon.id);
});

afterEach(() => {
  for (const icon of allIcons()) unregisterIcon(icon.id);
  registerIcons(savedIcons);
});

describe("staticSvgIcon", () => {
  it("produces a static IconDefinition that mounts an <img> and only updates alt on label changes", () => {
    const u = makeUserIcon({ id: "abc", name: "Mesh", footprint: { w: 3, h: 2 }, calibration: { scale: 1.2, dx: 4, dy: -6 } });
    const def = staticSvgIcon(u);

    expect(def.id).toBe("user/abc");
    expect(def.name).toBe("Mesh");
    expect(def.pack).toBe("user");
    expect(def.kind).toBe("static");
    expect(def.footprint).toEqual({ w: 3, h: 2 });
    expect(def.calibration).toEqual({ scale: 1.2, dx: 4, dy: -6 });

    const host = document.createElement("div");
    const handle = def.mount(host, {
      intensity: 0.5,
      play: false,
      theme: "light",
      label: "Custom label",
      interactive: false,
    });

    const img = host.querySelector("img");
    expect(img).not.toBeNull();
    expect(host.children).toHaveLength(1);
    expect(img?.src).toBe(u.svgDataUrl);
    expect(img?.alt).toBe("Custom label");
    expect(img?.draggable).toBe(false);

    // Non-label updates are no-ops.
    handle.update({ intensity: 1, play: true, theme: "dark", interactive: true });
    expect(host.querySelector("img")).toBe(img);
    expect(img?.alt).toBe("Custom label");

    // Label update updates alt.
    handle.update({ label: "Renamed" });
    expect(img?.alt).toBe("Renamed");

    // Empty label falls back to icon name.
    handle.update({ label: "" });
    expect(img?.alt).toBe("Mesh");

    handle.destroy();
    expect(host.children).toHaveLength(0);
  });

  it("Review Focus 4: mounts hostile SVG strictly inside <img> so scripts never enter the DOM", () => {
    const hostileSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="window.__pwned=1"><script>window.__pwned=1</script><rect width="10" height="10"/></svg>';
    const u = makeUserIcon({
      id: "hostile",
      name: "Hostile",
      svgDataUrl: `data:image/svg+xml;base64,${btoa(hostileSvg)}`,
    });
    const def = staticSvgIcon(u);
    const host = document.createElement("div");
    document.body.appendChild(host);

    const handle = def.mount(host, {
      intensity: 0.5,
      play: true,
      theme: "light",
      label: "Hostile",
      interactive: true,
    });

    expect(host.querySelector("script")).toBeNull();
    expect(host.querySelector("svg")).toBeNull();
    expect(host.querySelector("img")).not.toBeNull();
    expect((window as unknown as { __pwned?: unknown }).__pwned).toBeUndefined();

    handle.destroy();
    host.remove();
  });

  it("refuses non-SVG data URLs (e.g. https://, data:image/png) via onError without mounting an <img>", () => {
    const disallowed = [
      "https://example.com/tracker.svg",
      "http://example.com/icon.svg",
      "data:image/png;base64,iVBORw0KGgo=",
      "data:text/html,<script>alert(1)</script>",
      "javascript:alert(1)",
    ];

    for (const url of disallowed) {
      const u = makeUserIcon({ id: "bad", name: "Bad", svgDataUrl: url });
      const def = staticSvgIcon(u);
      const host = document.createElement("div");
      const onError = vi.fn();

      const handle = def.mount(host, {
        intensity: 0.5,
        play: false,
        theme: "light",
        label: "Bad",
        interactive: false,
        onError,
      });

      expect(onError).toHaveBeenCalledTimes(1);
      expect(host.querySelector("img")).toBeNull();
      expect(() => handle.update({ label: "Changed" })).not.toThrow();
      expect(() => handle.destroy()).not.toThrow();
    }

    // Case-insensitive data:image/svg+xml URLs are accepted.
    const upper = makeUserIcon({
      id: "upper",
      name: "Upper",
      svgDataUrl: "DATA:IMAGE/SVG+XML;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=",
    });
    const host = document.createElement("div");
    const onError = vi.fn();
    const handle = staticSvgIcon(upper).mount(host, {
      intensity: 0.5,
      play: false,
      theme: "light",
      label: "Upper",
      interactive: false,
      onError,
    });
    expect(onError).not.toHaveBeenCalled();
    expect(host.querySelector("img")).not.toBeNull();
    handle.destroy();
  });
});

describe("mergeFileIcons", () => {
  it("case 1: same id with same content adds nothing", () => {
    const mine = [makeUserIcon({ id: "a", svgDataUrl: SVG_A })];
    const fromFile = [makeUserIcon({ id: "a", svgDataUrl: SVG_A, name: "Different name" })];

    const res = mergeFileIcons(mine, fromFile);
    expect(res.add).toEqual([]);
    expect(res.idMap).toEqual({});
  });

  it("case 2: missing id is offered for adding under the same id", () => {
    const mine = [makeUserIcon({ id: "a", svgDataUrl: SVG_A })];
    const incoming = makeUserIcon({ id: "b", name: "Queue", svgDataUrl: SVG_B });

    const res = mergeFileIcons(mine, [incoming]);
    expect(res.add).toEqual([incoming]);
    expect(res.idMap).toEqual({});
  });

  it("case 3: same id with different content is added under a new id and recorded in idMap", () => {
    const mine = [makeUserIcon({ id: "a", svgDataUrl: SVG_A })];
    const incoming = makeUserIcon({ id: "a", name: "Alt", svgDataUrl: SVG_B });

    const res = mergeFileIcons(mine, [incoming]);
    expect(res.add).toHaveLength(1);
    const added = res.add[0]!;
    expect(added.id).not.toBe("a");
    expect(added.svgDataUrl).toBe(SVG_B);
    expect(added.name).toBe("Alt");
    expect(res.idMap).toEqual({ a: added.id });
  });

  it("handles all three conflict cases in a single batch", () => {
    const mine = [
      makeUserIcon({ id: "same", svgDataUrl: SVG_A }),
      makeUserIcon({ id: "clash", svgDataUrl: SVG_A }),
    ];
    const fromFile = [
      makeUserIcon({ id: "same", svgDataUrl: SVG_A }),
      makeUserIcon({ id: "fresh", svgDataUrl: SVG_B }),
      makeUserIcon({ id: "clash", svgDataUrl: SVG_B }),
    ];

    const res = mergeFileIcons(mine, fromFile);
    expect(res.add).toHaveLength(2);
    expect(res.add[0]!.id).toBe("fresh");
    expect(res.add[1]!.id).not.toBe("clash");
    expect(res.idMap).toEqual({ clash: res.add[1]!.id });
  });
});

describe("syncMyIconsToRegistry and embedded-first resolution", () => {
  it("syncs user icons into the registry without disturbing built-in icons", () => {
    const builtin: IconDefinition = {
      id: "hairline/router",
      name: "Router",
      pack: "hairline",
      tags: ["network"],
      kind: "animated",
      footprint: { w: 1, h: 1 },
      calibration: { scale: 1, dx: 0, dy: 0 },
      mount: () => ({ update() {}, destroy() {} }),
    };
    registerIcons([builtin]);

    const u1 = makeUserIcon({ id: "one", name: "One" });
    const u2 = makeUserIcon({ id: "two", name: "Two" });
    syncMyIconsToRegistry([u1, u2]);

    expect(getIcon("hairline/router")).toBe(builtin);
    expect(getIcon("user/one")?.name).toBe("One");
    expect(getIcon("user/two")?.name).toBe("Two");

    // Remove u1, update u2.
    syncMyIconsToRegistry([makeUserIcon({ id: "two", name: "Two updated", footprint: { w: 3, h: 3 } })]);
    expect(getIcon("user/one")).toBeUndefined();
    expect(getIcon("user/two")?.name).toBe("Two updated");
    expect(getIcon("user/two")?.footprint).toEqual({ w: 3, h: 3 });
    expect(getIcon("hairline/router")).toBe(builtin);
  });

  it("prefers embedded diagram.userIcons over My icons in registry and falls back cleanly", () => {
    const registryCopy = makeUserIcon({
      id: "shared",
      name: "Registry copy",
      svgDataUrl: SVG_A,
      footprint: { w: 2, h: 2 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    });
    const embeddedCopy = makeUserIcon({
      id: "shared",
      name: "Embedded copy",
      svgDataUrl: SVG_B,
      footprint: { w: 4, h: 3 },
      calibration: { scale: 1.5, dx: 10, dy: -5 },
    });
    syncMyIconsToRegistry([registryCopy]);

    const withEmbedded = { ...createDiagram("With embedded"), userIcons: [embeddedCopy] };
    const withoutEmbedded = createDiagram("Without embedded");

    const resolvedEmbedded = resolveDiagramIcon(withEmbedded, "user/shared");
    expect(resolvedEmbedded?.name).toBe("Embedded copy");
    expect(resolvedEmbedded?.calibration).toEqual({ scale: 1.5, dx: 10, dy: -5 });
    expect(diagramFootprintOf(withEmbedded, "user/shared")).toEqual({ w: 4, h: 3 });

    // Stable reference for the same embedded UserIcon object (avoids NodeFigure remounts).
    expect(resolveDiagramIcon(withEmbedded, "user/shared")).toBe(resolvedEmbedded);

    // Fallback to My icons when not embedded.
    const resolvedFallback = resolveDiagramIcon(withoutEmbedded, "user/shared");
    expect(resolvedFallback?.name).toBe("Registry copy");
    expect(diagramFootprintOf(withoutEmbedded, "user/shared")).toEqual({ w: 2, h: 2 });
  });
});
