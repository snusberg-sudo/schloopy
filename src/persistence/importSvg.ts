import { newId, type UserIcon } from "../core/model";

export const MAX_SVG_BYTES = 1_048_576;

export const SVG_TOO_LARGE_ERROR = "SVG files must be 1 MB or smaller";
export const NOT_SVG_ERROR = "That file isn't an SVG";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEFAULT_FOOTPRINT = { w: 2, h: 2 } as const;
const DEFAULT_CALIBRATION = { scale: 1, dx: 0, dy: 0 } as const;

export type ImportSvgResult =
  | { ok: true; icon: UserIcon }
  | { ok: false; error: string };

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === "function") {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsText(file, "utf-8");
  });
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function deriveIconName(filename: string): string {
  const stripped = filename.replace(/\.svg$/i, "").trim();
  return stripped || "Custom icon";
}

function ensureSvgNamespace(svgText: string, root: Element): string {
  if (root.namespaceURI === SVG_NS || root.getAttribute("xmlns")) {
    return svgText;
  }
  return svgText.replace(/<svg\b/i, `<svg xmlns="${SVG_NS}"`);
}

/**
 * Reads, validates, and encodes a user-selected SVG file into a self-contained `UserIcon`.
 * Refuses files over 1 MiB or anything whose parsed XML root is not `<svg>`.
 */
export async function readSvgFile(file: File): Promise<ImportSvgResult> {
  if (file.size > MAX_SVG_BYTES) {
    return { ok: false, error: SVG_TOO_LARGE_ERROR };
  }

  let rawText: string;
  try {
    rawText = await readFileAsText(file);
  } catch {
    return { ok: false, error: NOT_SVG_ERROR };
  }

  if (new TextEncoder().encode(rawText).byteLength > MAX_SVG_BYTES) {
    return { ok: false, error: SVG_TOO_LARGE_ERROR };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: NOT_SVG_ERROR };
  }

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(trimmed, "image/svg+xml");
  } catch {
    return { ok: false, error: NOT_SVG_ERROR };
  }

  if (
    doc.querySelector("parsererror") !== null ||
    doc.getElementsByTagName("parsererror").length > 0
  ) {
    return { ok: false, error: NOT_SVG_ERROR };
  }

  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() !== "svg") {
    return { ok: false, error: NOT_SVG_ERROR };
  }

  // Reject XML documents with a non-SVG namespace (e.g. XHTML).
  if (root.namespaceURI !== null && root.namespaceURI !== SVG_NS) {
    return { ok: false, error: NOT_SVG_ERROR };
  }

  const normalizedSvg = ensureSvgNamespace(trimmed, root);
  const svgDataUrl = `data:image/svg+xml;base64,${utf8ToBase64(normalizedSvg)}`;

  return {
    ok: true,
    icon: {
      id: newId(),
      name: deriveIconName(file.name),
      svgDataUrl,
      footprint: { ...DEFAULT_FOOTPRINT },
      calibration: { ...DEFAULT_CALIBRATION },
    },
  };
}
