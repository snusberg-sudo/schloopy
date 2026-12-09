import { describe, expect, it } from "vitest";
import { MAX_SVG_BYTES, readSvgFile } from "../importSvg";

const VALID_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#232327"/></svg>';

describe("readSvgFile", () => {
  it("exports MAX_SVG_BYTES as 1 MiB (1_048_576)", () => {
    expect(MAX_SVG_BYTES).toBe(1_048_576);
  });

  it("imports a valid SVG file with default 2x2 footprint and identity calibration", async () => {
    const file = new File([VALID_SVG], "Gateway.svg", { type: "image/svg+xml" });
    const result = await readSvgFile(file);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.icon.id).toBeTruthy();
    expect(result.icon.name).toBe("Gateway");
    expect(result.icon.svgDataUrl).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(result.icon.footprint).toEqual({ w: 2, h: 2 });
    expect(result.icon.calibration).toEqual({ scale: 1, dx: 0, dy: 0 });
  });

  it("adds the SVG namespace when an SVG omits xmlns so <img> renders it reliably", async () => {
    const bareSvg = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>';
    const file = new File([bareSvg], "circle.svg", { type: "image/svg+xml" });
    const result = await readSvgFile(file);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const base64 = result.icon.svgDataUrl.replace(/^data:image\/svg\+xml;base64,/, "");
    const decoded = atob(base64);
    expect(decoded).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it("encodes Unicode SVG content cleanly into a base64 data URL", async () => {
    const unicodeSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="4" y="32">Λαμπρός 🚀</text></svg>';
    const file = new File([unicodeSvg], "unicode.svg", { type: "image/svg+xml" });
    const result = await readSvgFile(file);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.icon.svgDataUrl).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it("refuses a 2 MB file with the exact size error", async () => {
    const padding = " ".repeat(2 * 1024 * 1024);
    const bigSvg = `<svg xmlns="http://www.w3.org/2000/svg">${padding}</svg>`;
    const file = new File([bigSvg], "huge.svg", { type: "image/svg+xml" });
    const result = await readSvgFile(file);

    expect(result).toEqual({
      ok: false,
      error: "SVG files must be 1 MB or smaller",
    });
  });

  it("refuses a file one byte over MAX_SVG_BYTES and accepts an exact MAX_SVG_BYTES SVG", async () => {
    const prefix = '<svg xmlns="http://www.w3.org/2000/svg"><!--';
    const suffix = "--></svg>";
    const exactBody = "a".repeat(MAX_SVG_BYTES - prefix.length - suffix.length);
    const exactFile = new File([prefix + exactBody + suffix], "exact.svg", { type: "image/svg+xml" });
    const overFile = new File([prefix + exactBody + "a" + suffix], "over.svg", { type: "image/svg+xml" });

    expect((await readSvgFile(exactFile)).ok).toBe(true);
    expect(await readSvgFile(overFile)).toEqual({
      ok: false,
      error: "SVG files must be 1 MB or smaller",
    });
  });

  it("refuses a PNG renamed .svg with the exact not-SVG error", async () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const file = new File([pngBytes], "logo.svg", { type: "image/svg+xml" });
    const result = await readSvgFile(file);

    expect(result).toEqual({
      ok: false,
      error: "That file isn't an SVG",
    });
  });

  it("refuses HTML, malformed XML, and empty files renamed .svg", async () => {
    const htmlFile = new File(["<html><body>not svg</body></html>"], "page.svg", { type: "image/svg+xml" });
    const brokenXml = new File(["<svg><rect></svg>"], "broken.svg", { type: "image/svg+xml" });
    const emptyFile = new File(["   "], "empty.svg", { type: "image/svg+xml" });

    for (const f of [htmlFile, brokenXml, emptyFile]) {
      expect(await readSvgFile(f)).toEqual({
        ok: false,
        error: "That file isn't an SVG",
      });
    }
  });
});
