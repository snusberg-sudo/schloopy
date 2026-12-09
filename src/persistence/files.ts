import type { Diagram } from "../core/model";
import { loadDiagram, type LoadResult } from "../core/schema";

export const BAD_DIAGRAM_FILE_ERROR = "Not a Schloopy diagram file";

/** Normalize a diagram title into a safe lowercase filename slug (falls back to `"diagram"`). */
export function titleSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "diagram";
}

/** Normalize a diagram title into a safe `<slug>.schloopy.json` filename. */
export function fileName(title: string): string {
  return `${titleSlug(title)}.schloopy.json`;
}

/** Serialize a diagram as pretty-printed JSON. */
export function diagramToBlob(d: Diagram): Blob {
  return new Blob([JSON.stringify(d, null, 2)], { type: "application/json" });
}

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

/** Read, parse, and validate a `.schloopy.json` file. */
export async function readDiagramFile(file: File): Promise<LoadResult> {
  let rawText: string;
  try {
    rawText = await readFileAsText(file);
  } catch {
    return { ok: false, error: BAD_DIAGRAM_FILE_ERROR };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: BAD_DIAGRAM_FILE_ERROR };
  }

  return loadDiagram(parsed);
}

/** Trigger a browser download for a Blob under the given filename. */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Defer revocation so Firefox and WebKit finish initiating the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
