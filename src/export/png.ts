const SVG_NS = "http://www.w3.org/2000/svg";

function parseSvgDimensions(svg: SVGSVGElement): { width: number; height: number } {
  const attrW = Number(svg.getAttribute("width"));
  const attrH = Number(svg.getAttribute("height"));
  if (Number.isFinite(attrW) && attrW > 0 && Number.isFinite(attrH) && attrH > 0) {
    return { width: attrW, height: attrH };
  }
  const viewBox = svg.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
  if (viewBox && viewBox.length === 4 && Number.isFinite(viewBox[2]) && viewBox[2]! > 0 && Number.isFinite(viewBox[3]) && viewBox[3]! > 0) {
    return { width: viewBox[2]!, height: viewBox[3]! };
  }
  throw new Error("Exported SVG has invalid dimensions");
}

/** Rasterizes a composed SVG element into a PNG Blob at the requested scale (`1`, `2`, or `4`). */
export async function svgToPngBlob(svg: SVGSVGElement, scale: 1 | 2 | 4): Promise<Blob> {
  const { width, height } = parseSvgDimensions(svg);
  if (!svg.getAttribute("xmlns")) {
    svg.setAttribute("xmlns", SVG_NS);
  }
  const xml = new XMLSerializer().serializeToString(svg);
  const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;

  const img = new window.Image();
  img.width = width;
  img.height = height;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Failed to load exported SVG for PNG conversion"));
    img.src = dataUrl;
  });

  if (typeof img.decode === "function") {
    await img.decode().catch(() => {});
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable");
  }
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0, width, height);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to encode PNG image"));
    }, "image/png");
  });
}
