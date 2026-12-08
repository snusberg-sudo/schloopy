import type { Figure, HairlineOptions } from "@lucasmarkes/hairline";
import type { Size } from "../../core/geometry";
import type { Calibration } from "../../core/model";
import type { IconDefinition, IconHandle, IconOptions } from "../types";

type HairlineModule = typeof import("@lucasmarkes/hairline");
type FigureFn = (el: HTMLElement, options?: HairlineOptions) => Figure;

const DEFAULT_FOOTPRINT: Size = { w: 2, h: 2 };
const DEFAULT_CALIBRATION: Calibration = { scale: 0.75, dx: 0, dy: 0 };

let modulePromise: Promise<HairlineModule> | undefined;

/** Imports the package once and shares the promise; a failed import may be retried. */
function loadPackage(): Promise<HairlineModule> {
  modulePromise ??= import("@lucasmarkes/hairline").catch((error: unknown) => {
    modulePromise = undefined;
    throw error;
  });
  return modulePromise;
}

/** The package knows nothing of `interactive` (the canvas handles pointer-events) or `onError`. */
function toPackageOptions(opts: Partial<IconOptions>): HairlineOptions {
  const { interactive: _interactive, onError: _onError, ...rest } = opts;
  return rest;
}

export function hairlinePackageIcon(meta: {
  fn: string;
  name: string;
  tags: string[];
  footprint?: Size;
  calibration?: Calibration;
}): IconDefinition {
  return {
    id: `hairline/${meta.fn}`,
    name: meta.name,
    pack: "hairline",
    tags: meta.tags,
    kind: "animated",
    footprint: meta.footprint ?? DEFAULT_FOOTPRINT,
    calibration: meta.calibration ?? DEFAULT_CALIBRATION,
    mount(host, opts): IconHandle {
      let figure: Figure | undefined;
      let destroyed = false;
      let pending: Partial<IconOptions> | undefined;

      /** Logs the failure, drops the figure and tells the owner once. */
      const fail = (message: string, error: unknown) => {
        console.error(message, error);
        try {
          figure?.destroy();
        } catch {
          // Already broken; nothing more to clean up.
        }
        figure = undefined;
        destroyed = true;
        pending = undefined;
        opts.onError?.(error);
      };

      loadPackage().then(
        (mod) => {
          if (destroyed) return;
          try {
            const fn = (mod as unknown as Record<string, FigureFn | undefined>)[meta.fn];
            if (typeof fn !== "function") throw new Error(`@lucasmarkes/hairline has no figure "${meta.fn}"`);
            figure = fn(host, toPackageOptions(opts));
            if (pending) figure.update(toPackageOptions(pending));
            pending = undefined;
          } catch (error: unknown) {
            fail(`Hairline figure "${meta.fn}" failed to mount`, error);
          }
        },
        (error: unknown) => {
          if (!destroyed) fail("Could not load @lucasmarkes/hairline", error);
        },
      );

      return {
        update(next) {
          if (destroyed) return;
          if (!figure) {
            pending = { ...pending, ...next };
            return;
          }
          try {
            figure.update(toPackageOptions(next));
          } catch (error: unknown) {
            fail(`Hairline figure "${meta.fn}" failed to update`, error);
          }
        },
        destroy() {
          if (destroyed) return;
          destroyed = true;
          pending = undefined;
          figure?.destroy();
          figure = undefined;
        },
      };
    },
  };
}
