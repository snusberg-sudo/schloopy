import type { Size } from "../core/geometry";
import type { Calibration } from "../core/model";

export interface IconOptions {
  intensity: number;
  play: boolean;
  theme: "light" | "dark";
  label: string;
  onRead?: (text: string) => void;
  interactive: boolean;
  /** Called if the figure fails to load, mount or update; the canvas then shows a placeholder. */
  onError?: (error: unknown) => void;
}

export interface IconHandle {
  update(opts: Partial<IconOptions>): void;
  destroy(): void;
}

export interface IconDefinition {
  id: string; // stable, e.g. "hairline/router", "schloopy/database", "user/<uuid>"
  name: string;
  pack: "hairline" | "schloopy" | "user";
  tags: string[]; // for search
  kind: "animated" | "static";
  footprint: Size; // in tiles
  calibration: Calibration; // fits the 400×320 frame onto the footprint
  /** Synchronous. Lazy adapters return at once, queue updates and cancel cleanly on destroy. */
  mount(host: HTMLElement, opts: IconOptions): IconHandle;
}
