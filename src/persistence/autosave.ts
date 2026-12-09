import type { Diagram } from "../core/model";

export type AutosaverOptions = {
  delayMs?: number;
  onError?: (err: unknown) => void;
};

export type Autosaver = {
  schedule(d: Diagram): void;
  flush(): Promise<void>;
  cancel(): void;
  dispose(): void;
};

/**
 * Debounced autosaver that coalesces rapid edits and persists only the latest diagram.
 * Serialises writes so an in-flight save finishes before the next one begins, and routes
 * any failure to `onError` instead of leaving an unhandled rejection.
 */
export function createAutosaver(
  save: (d: Diagram) => Promise<unknown>,
  delayMsOrOptions: number | AutosaverOptions = 500,
  extraOptions?: { onError?: (err: unknown) => void },
): Autosaver {
  const delayMs =
    typeof delayMsOrOptions === "number" ? delayMsOrOptions : (delayMsOrOptions.delayMs ?? 500);
  const onError =
    typeof delayMsOrOptions === "number" ? extraOptions?.onError : delayMsOrOptions.onError;

  let pending: Diagram | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let disposed = false;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const runSave = async (diagram: Diagram): Promise<void> => {
    try {
      await save(diagram);
    } catch (err) {
      onError?.(err);
    }
  };

  const startPending = (): Promise<void> => {
    if (inFlight !== null) return inFlight;
    if (disposed || pending === null) return Promise.resolve();

    const next = pending;
    pending = null;

    const current = runSave(next).finally(() => {
      if (inFlight === current) {
        inFlight = null;
        if (!disposed && pending !== null && timer === null) {
          void startPending();
        }
      }
    });
    inFlight = current;
    return current;
  };

  return {
    schedule(d) {
      if (disposed) return;
      pending = d;
      clearTimer();
      timer = setTimeout(() => {
        timer = null;
        void startPending();
      }, delayMs);
    },

    async flush() {
      clearTimer();
      while (inFlight !== null || (!disposed && pending !== null)) {
        if (inFlight !== null) {
          await inFlight;
        }
        if (!disposed && pending !== null) {
          await startPending();
        }
      }
    },

    cancel() {
      clearTimer();
      pending = null;
    },

    dispose() {
      disposed = true;
      clearTimer();
      pending = null;
    },
  };
}
