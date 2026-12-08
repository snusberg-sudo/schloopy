import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { figure, router, broken } = vi.hoisted(() => {
  const figure = { update: vi.fn(), destroy: vi.fn() };
  return {
    figure,
    router: vi.fn((_el: HTMLElement, _opts?: unknown) => figure),
    broken: vi.fn((_el: HTMLElement, _opts?: unknown): typeof figure => {
      throw new Error("figure blew up");
    }),
  };
});

vi.mock("@lucasmarkes/hairline", () => ({ router, broken }));

import { hairlinePackageIcon } from "../adapters/hairlinePackage";
import { PACKAGE_ICONS } from "../packageManifest";
import type { IconOptions } from "../types";

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const icon = hairlinePackageIcon({ fn: "router", name: "Router", tags: ["network"] });
const onRead = vi.fn();
const opts: IconOptions = { intensity: 0.5, play: false, theme: "light", label: "Router", onRead, interactive: true };

beforeEach(() => {
  router.mockClear();
  figure.update.mockClear();
  figure.destroy.mockClear();
});

describe("hairlinePackageIcon", () => {
  it("describes the icon with the default footprint and calibration", () => {
    expect(icon.id).toBe("hairline/router");
    expect(icon.pack).toBe("hairline");
    expect(icon.kind).toBe("animated");
    expect(icon.calibration).toEqual({ scale: 0.75, dx: 0, dy: 0 });
    expect(icon.footprint).toEqual({ w: 2, h: 2 });
  });

  it("honours a custom footprint and calibration", () => {
    const custom = hairlinePackageIcon({
      fn: "router",
      name: "Router",
      tags: [],
      footprint: { w: 3, h: 1 },
      calibration: { scale: 1, dx: 2, dy: 3 },
    });
    expect(custom.footprint).toEqual({ w: 3, h: 1 });
    expect(custom.calibration).toEqual({ scale: 1, dx: 2, dy: 3 });
  });

  it("mounts the figure once the package has loaded, without the interactive flag", async () => {
    const host = document.createElement("div");
    icon.mount(host, opts);
    expect(router).not.toHaveBeenCalled();
    await flush();
    expect(router).toHaveBeenCalledTimes(1);
    expect(router).toHaveBeenCalledWith(host, {
      intensity: 0.5,
      play: false,
      theme: "light",
      label: "Router",
      onRead,
    });
    expect(Object.keys(router.mock.calls[0]?.[1] as object)).not.toContain("interactive");
    expect(figure.update).not.toHaveBeenCalled();
  });

  it("forwards only the latest merged updates made before the load resolves", async () => {
    const handle = icon.mount(document.createElement("div"), opts);
    handle.update({ play: true });
    handle.update({ intensity: 0.9 });
    await flush();
    expect(router).toHaveBeenCalledTimes(1);
    expect(figure.update).toHaveBeenCalledTimes(1);
    expect(figure.update).toHaveBeenCalledWith({ play: true, intensity: 0.9 });
  });

  it("passes updates straight through after the load, dropping interactive", async () => {
    const handle = icon.mount(document.createElement("div"), opts);
    await flush();
    handle.update({ play: true, interactive: false });
    expect(figure.update).toHaveBeenCalledWith({ play: true });
  });

  it("never calls the figure function when destroyed before the load resolves", async () => {
    const handle = icon.mount(document.createElement("div"), opts);
    handle.destroy();
    await flush();
    expect(router).not.toHaveBeenCalled();
    expect(figure.destroy).not.toHaveBeenCalled();
  });

  it("destroys the figure, and ignores updates and a second destroy afterwards", async () => {
    const handle = icon.mount(document.createElement("div"), opts);
    await flush();
    handle.destroy();
    handle.destroy();
    handle.update({ play: true });
    expect(figure.destroy).toHaveBeenCalledTimes(1);
    expect(figure.update).not.toHaveBeenCalled();
  });
});

describe("hairlinePackageIcon failures", () => {
  const onError = vi.fn();
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    onError.mockClear();
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("reports a figure function that throws on mount through onError, without an unhandled rejection", async () => {
    const bad = hairlinePackageIcon({ fn: "broken", name: "Broken", tags: [] });
    const handle = bad.mount(document.createElement("div"), { ...opts, onError });
    await flush();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
    expect(consoleError).toHaveBeenCalled();
    // The handle stays safe to use.
    handle.update({ play: true });
    handle.destroy();
  });

  it("does not pass onError to the package", async () => {
    icon.mount(document.createElement("div"), { ...opts, onError });
    await flush();
    expect(Object.keys(router.mock.calls[0]?.[1] as object)).not.toContain("onError");
  });

  it("reports an unknown figure name through onError", async () => {
    const missing = hairlinePackageIcon({ fn: "nope", name: "Nope", tags: [] });
    missing.mount(document.createElement("div"), { ...opts, onError });
    await flush();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("reports a queued update that throws through onError", async () => {
    figure.update.mockImplementationOnce(() => {
      throw new Error("update blew up");
    });
    const handle = icon.mount(document.createElement("div"), { ...opts, onError });
    handle.update({ play: true });
    await flush();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("reports an update that throws after the load through onError", async () => {
    const handle = icon.mount(document.createElement("div"), { ...opts, onError });
    await flush();
    figure.update.mockImplementationOnce(() => {
      throw new Error("update blew up");
    });
    expect(() => handle.update({ intensity: 0.2 })).not.toThrow();
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe("PACKAGE_ICONS", () => {
  it("lists all 33 figures with unique ids and tags", () => {
    expect(PACKAGE_ICONS).toHaveLength(33);
    expect(new Set(PACKAGE_ICONS.map((i) => i.id)).size).toBe(33);
    for (const i of PACKAGE_ICONS) {
      expect(i.id.startsWith("hairline/")).toBe(true);
      expect(i.tags.length).toBeGreaterThan(0);
    }
    const byId = (id: string) => PACKAGE_ICONS.find((i) => i.id === id);
    expect(byId("hairline/cabinet")?.tags).toEqual(expect.arrayContaining(["server", "rack", "blade"]));
    expect(byId("hairline/router")?.tags).toEqual(expect.arrayContaining(["network", "wifi", "gateway"]));
    expect(byId("hairline/vault")?.tags).toEqual(expect.arrayContaining(["security", "secrets", "safe"]));
  });
});
