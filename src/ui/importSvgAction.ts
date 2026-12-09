import type { UserIcon } from "../core/model";
import { readSvgFile } from "../persistence/importSvg";
import { usePersistence } from "../persistence/persistenceStore";
import { useToast } from "./toastStore";

/** Reads a chosen SVG file, validates it, persists it to My icons, and notifies via toast. */
export async function importSvgFromFile(file: File): Promise<UserIcon | null> {
  const result = await readSvgFile(file);
  if (!result.ok) {
    useToast.getState().push({ tone: "error", message: result.error });
    return null;
  }
  await usePersistence.getState().addMyIcon(result.icon);
  useToast.getState().push({ tone: "info", message: `Added ${result.icon.name} to My icons` });
  return result.icon;
}
