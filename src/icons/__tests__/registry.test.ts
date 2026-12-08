import { afterEach, describe, expect, it, vi } from "vitest";
import {
  allIcons,
  footprintOf,
  getIcon,
  registerIcons,
  searchIcons,
  subscribeIcons,
  unregisterIcon,
} from "../registry";
import type { IconDefinition } from "../types";

function def(id: string, pack: IconDefinition["pack"], name: string, tags: string[] = []): IconDefinition {
  return {
    id,
    name,
    pack,
    tags,
    kind: "static",
    footprint: { w: 1, h: 1 },
    calibration: { scale: 1, dx: 0, dy: 0 },
    mount: () => ({ update() {}, destroy() {} }),
  };
}

const TEST_IDS = ["hairline/cabinet", "hairline/router", "schloopy/database", "user/abc", "x/replace"];

afterEach(() => {
  for (const id of TEST_IDS) unregisterIcon(id);
});

describe("icon registry", () => {
  it("registers, gets and unregisters icons", () => {
    const cabinet = def("hairline/cabinet", "hairline", "Cabinet", ["server", "rack"]);
    registerIcons([cabinet]);
    expect(getIcon("hairline/cabinet")).toBe(cabinet);
    unregisterIcon("hairline/cabinet");
    expect(getIcon("hairline/cabinet")).toBeUndefined();
  });

  it("replaces an icon registered again under the same id", () => {
    registerIcons([def("x/replace", "user", "Old")]);
    registerIcons([def("x/replace", "user", "New")]);
    expect(allIcons().filter((i) => i.id === "x/replace")).toHaveLength(1);
    expect(getIcon("x/replace")?.name).toBe("New");
  });

  it("finds icons by tag, case-insensitively", () => {
    registerIcons([def("hairline/cabinet", "hairline", "Cabinet", ["server", "rack", "blade"])]);
    expect(searchIcons("rack").map((i) => i.id)).toContain("hairline/cabinet");
    expect(searchIcons("RACK").map((i) => i.id)).toContain("hairline/cabinet");
    expect(searchIcons("cabin").map((i) => i.id)).toContain("hairline/cabinet");
    expect(searchIcons("zzzz-nothing")).toEqual([]);
  });

  it("returns every icon for an empty query, grouped hairline, schloopy, user", () => {
    registerIcons([
      def("user/abc", "user", "Mine"),
      def("schloopy/database", "schloopy", "Database"),
      def("hairline/router", "hairline", "Router"),
    ]);
    const packs = searchIcons("")
      .map((i) => i.pack)
      .filter((_, idx, arr) => arr.indexOf(_) === idx);
    expect(packs).toEqual(["hairline", "schloopy", "user"]);
    expect(searchIcons("   ")).toEqual(allIcons());
  });

  it("gives footprints, defaulting to 2x2 for unknown ids", () => {
    registerIcons([def("hairline/router", "hairline", "Router")]);
    expect(footprintOf("hairline/router")).toEqual({ w: 1, h: 1 });
    expect(footprintOf("nope")).toEqual({ w: 2, h: 2 });
  });

  it("notifies subscribers after register and unregister until unsubscribed", () => {
    const cb = vi.fn();
    const off = subscribeIcons(cb);
    registerIcons([def("user/abc", "user", "Mine")]);
    expect(cb).toHaveBeenCalledTimes(1);
    registerIcons([def("user/abc", "user", "Mine 2")]);
    expect(cb).toHaveBeenCalledTimes(2);
    unregisterIcon("user/abc");
    expect(cb).toHaveBeenCalledTimes(3);
    off();
    registerIcons([def("user/abc", "user", "Mine")]);
    expect(cb).toHaveBeenCalledTimes(3);
  });
});
