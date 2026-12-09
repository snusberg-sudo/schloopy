import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createDiagram } from "../../core/model";
import { ICON_DRAG_TYPE, useIconDrag } from "../../canvas/iconDrag";
import { allIcons, registerIcons, unregisterIcon } from "../../icons/registry";
import type { IconDefinition, IconOptions } from "../../icons/types";
import { useEditor } from "../../store/editorStore";
import { LibraryPanel } from "../LibraryPanel";

type Mounted = { id: string; opts: IconOptions; update: Mock<(o: Partial<IconOptions>) => void>; destroy: Mock<() => void> };
let mounted: Mounted[];

const icon = (id: string, name: string, pack: IconDefinition["pack"], tags: string[] = []): IconDefinition => ({
  id,
  name,
  pack,
  tags,
  kind: "animated",
  footprint: { w: 2, h: 2 },
  calibration: { scale: 0.75, dx: 0, dy: 0 },
  mount(_host, opts) {
    const m: Mounted = { id, opts, update: vi.fn(), destroy: vi.fn() };
    mounted.push(m);
    return { update: m.update, destroy: m.destroy };
  },
});

const FIXTURE = [
  icon("t/router", "Router", "hairline", ["network", "wifi"]),
  icon("t/cabinet", "Cabinet", "hairline", ["rack", "server"]),
  icon("t/database", "Database", "schloopy", ["storage"]),
];

/** Test IntersectionObserver: `show` / `hide` drive every observed element. */
let observed: Set<{ target: Element; cb: IntersectionObserverCallback }>;
function setIntersecting(target: Element, isIntersecting: boolean) {
  for (const o of observed) {
    if (o.target === target) o.cb([{ isIntersecting, target } as IntersectionObserverEntry], {} as IntersectionObserver);
  }
}
const thumb = (id: string) => document.querySelector(`[data-icon-id="${id}"] .icon-thumb`)!;

let saved: IconDefinition[];

beforeEach(() => {
  mounted = [];
  observed = new Set();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private entries: { target: Element; cb: IntersectionObserverCallback }[] = [];
      constructor(private cb: IntersectionObserverCallback) {}
      observe(target: Element) {
        const entry = { target, cb: this.cb };
        this.entries.push(entry);
        observed.add(entry);
      }
      disconnect() {
        for (const e of this.entries) observed.delete(e);
      }
    },
  );
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener() {}, removeEventListener() {} });
  saved = allIcons();
  for (const i of saved) unregisterIcon(i.id);
  registerIcons(FIXTURE);
  useEditor.getState().loadDiagram(createDiagram("Test"));
  useEditor.getState().setMode("edit");
  useIconDrag.getState().end();
});

afterEach(() => {
  cleanup();
  for (const i of FIXTURE) unregisterIcon(i.id);
  registerIcons(saved);
  vi.unstubAllGlobals();
});

describe("LibraryPanel sections and search", () => {
  it("lists icons under Hairline and Schloopy and always shows My icons with Import SVG", () => {
    render(<LibraryPanel />);
    const hairline = screen.getByRole("region", { name: "Hairline" });
    expect(within(hairline).getAllByRole("button").map((b) => b.dataset.iconId)).toEqual(["t/router", "t/cabinet"]);
    expect(within(screen.getByRole("region", { name: "Schloopy" })).getAllByRole("button")).toHaveLength(1);
    const myIcons = screen.getByRole("region", { name: "My icons" });
    expect(within(myIcons).getByRole("button", { name: "Import SVG" })).toBeTruthy();
    expect(myIcons.querySelectorAll(".library-item")).toHaveLength(0);
  });

  it("shows registered user icons in My icons alongside Import SVG", () => {
    render(<LibraryPanel />);
    act(() => registerIcons([icon("user/abc", "Mine", "user")]));
    const myIcons = screen.getByRole("region", { name: "My icons" });
    expect(myIcons.querySelectorAll(".library-item")).toHaveLength(1);
    expect(within(myIcons).getByRole("button", { name: "Import SVG" })).toBeTruthy();
    act(() => unregisterIcon("user/abc"));
  });

  it("filters by name and tags, and hides sections with no match", async () => {
    render(<LibraryPanel />);
    await userEvent.type(screen.getByPlaceholderText("Search icons"), "rack");
    expect(document.querySelector('[data-icon-id="t/cabinet"]')).not.toBeNull();
    expect(document.querySelector('[data-icon-id="t/router"]')).toBeNull();
    expect(screen.queryByRole("region", { name: "Schloopy" })).toBeNull();
  });

  it("says so when nothing matches", async () => {
    render(<LibraryPanel />);
    await userEvent.type(screen.getByPlaceholderText("Search icons"), "zzz");
    expect(screen.getByRole("status").textContent).toBe("No icons match “zzz”. Try a shorter word.");
    expect(screen.queryAllByRole("region")).toHaveLength(0);
  });
});

describe("LibraryPanel thumbnails", () => {
  it("mounts a static, non-interactive 64 px figure only while visible, and destroys it after", () => {
    render(<LibraryPanel />);
    expect(mounted).toHaveLength(0);
    act(() => setIntersecting(thumb("t/router"), true));
    expect(mounted.map((m) => m.id)).toEqual(["t/router"]);
    expect(mounted[0]!.opts).toMatchObject({ play: false, interactive: false });
    act(() => setIntersecting(thumb("t/router"), false));
    expect(mounted[0]!.destroy).toHaveBeenCalledTimes(1);
    act(() => setIntersecting(thumb("t/router"), true));
    expect(mounted).toHaveLength(2);
  });

  it("destroys visible figures when the panel unmounts", () => {
    render(<LibraryPanel />);
    act(() => setIntersecting(thumb("t/router"), true));
    cleanup();
    expect(mounted[0]!.destroy).toHaveBeenCalledTimes(1);
  });
});

describe("LibraryPanel placing", () => {
  const nodes = () => useEditor.getState().history.present.nodes;

  it("double-click adds the icon and selects it", () => {
    render(<LibraryPanel />);
    fireEvent.doubleClick(document.querySelector('[data-icon-id="t/router"]')!);
    expect(nodes()).toHaveLength(1);
    expect(nodes()[0]!.iconId).toBe("t/router");
    expect(useEditor.getState().selection).toEqual([nodes()[0]!.id]);
  });

  it("a second double-click lands on a different, non-overlapping tile", () => {
    render(<LibraryPanel />);
    const item = document.querySelector('[data-icon-id="t/router"]')!;
    fireEvent.doubleClick(item);
    fireEvent.doubleClick(item);
    expect(nodes()).toHaveLength(2);
    expect(nodes()[1]!.tile).not.toEqual(nodes()[0]!.tile);
  });

  it("Enter and Space on a focused item place it", async () => {
    render(<LibraryPanel />);
    const item = document.querySelector<HTMLElement>('[data-icon-id="t/router"]')!;
    item.focus();
    await userEvent.keyboard("{Enter}");
    expect(nodes()).toHaveLength(1);
    await userEvent.keyboard(" ");
    expect(nodes()).toHaveLength(2);
  });

  it("a plain click does nothing", async () => {
    render(<LibraryPanel />);
    await userEvent.click(document.querySelector('[data-icon-id="t/router"]')!);
    expect(nodes()).toHaveLength(0);
  });

  it("does nothing in view mode", () => {
    useEditor.getState().setMode("view");
    render(<LibraryPanel />);
    fireEvent.doubleClick(document.querySelector('[data-icon-id="t/router"]')!);
    expect(nodes()).toHaveLength(0);
  });

  it("dragstart carries the icon id and records the drag; dragend clears it", () => {
    render(<LibraryPanel />);
    const item = document.querySelector('[data-icon-id="t/router"]')!;
    const data = new Map<string, string>();
    const setDragImage = vi.fn();
    const dataTransfer = { setData: (t: string, v: string) => data.set(t, v), effectAllowed: "", setDragImage };
    fireEvent.dragStart(item, { dataTransfer });
    expect(data.get(ICON_DRAG_TYPE)).toBe("t/router");
    // The native drag image is replaced by a 1x1 transparent one.
    expect(setDragImage).toHaveBeenCalledTimes(1);
    expect(setDragImage.mock.calls[0]![0]).toBeInstanceOf(HTMLImageElement);
    expect(useIconDrag.getState().iconId).toBe("t/router");
    fireEvent.dragEnd(item);
    expect(useIconDrag.getState().iconId).toBeNull();
  });
});
