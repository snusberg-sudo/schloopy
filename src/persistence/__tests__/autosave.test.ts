import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagram, type Diagram } from "../../core/model";
import { createAutosaver } from "../autosave";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createAutosaver", () => {
  it("coalesces 5 rapid schedules into 1 save of the last diagram", async () => {
    const save = vi.fn(async (_d: Diagram) => {});
    const autosaver = createAutosaver(save, 500);

    const diagrams = [1, 2, 3, 4, 5].map((n) => createDiagram(`Draft ${n}`));
    for (const d of diagrams) {
      autosaver.schedule(d);
      vi.advanceTimersByTime(100);
    }

    expect(save).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(400);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(diagrams[4]);

    autosaver.dispose();
  });

  it("flushes the latest pending diagram immediately without double saving", async () => {
    const save = vi.fn(async (_d: Diagram) => {});
    const autosaver = createAutosaver(save, 500);

    const d1 = createDiagram("One");
    const d2 = createDiagram("Two");
    autosaver.schedule(d1);
    autosaver.schedule(d2);

    await autosaver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(d2);

    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);

    autosaver.dispose();
  });

  it("reports save failures through onError without throwing", async () => {
    const err = new DOMException("Quota exceeded", "QuotaExceededError");
    const save = vi.fn(async () => {
      throw err;
    });
    const onError = vi.fn();
    const autosaver = createAutosaver(save, { delayMs: 200, onError });

    autosaver.schedule(createDiagram("Too big"));
    await vi.advanceTimersByTimeAsync(200);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(err);

    autosaver.dispose();
  });

  it("waits for an in-flight save and persists a newer scheduled diagram on flush", async () => {
    let resolveFirst!: () => void;
    const savedTitles: string[] = [];
    const save = vi.fn((d: Diagram) => {
      savedTitles.push(d.title);
      if (savedTitles.length === 1) {
        return new Promise<void>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve();
    });

    const autosaver = createAutosaver(save, 500);
    autosaver.schedule(createDiagram("First"));
    vi.advanceTimersByTime(500);
    expect(savedTitles).toEqual(["First"]);

    // Schedule another save while the first is still in-flight.
    autosaver.schedule(createDiagram("Second"));
    const flushed = autosaver.flush();

    resolveFirst();
    await flushed;

    expect(savedTitles).toEqual(["First", "Second"]);
    autosaver.dispose();
  });

  it("saves a diagram whose debounce expired while a previous save was still in flight", async () => {
    let resolveFirst!: () => void;
    const savedTitles: string[] = [];
    const save = vi.fn((d: Diagram) => {
      savedTitles.push(d.title);
      if (savedTitles.length === 1) {
        return new Promise<void>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve();
    });

    const autosaver = createAutosaver(save, 200);
    autosaver.schedule(createDiagram("First"));
    vi.advanceTimersByTime(200);
    expect(savedTitles).toEqual(["First"]);

    // Schedule Second and let its debounce expire before First finishes.
    autosaver.schedule(createDiagram("Second"));
    vi.advanceTimersByTime(200);
    expect(savedTitles).toEqual(["First"]);

    resolveFirst();
    await Promise.resolve();
    await Promise.resolve();

    expect(savedTitles).toEqual(["First", "Second"]);
    autosaver.dispose();
  });

  it("cancels pending saves on cancel() and ignores schedules after dispose()", async () => {
    const save = vi.fn(async (_d: Diagram) => {});
    const autosaver = createAutosaver(save, 500);

    autosaver.schedule(createDiagram("Cancelled"));
    autosaver.cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).not.toHaveBeenCalled();

    autosaver.schedule(createDiagram("After cancel"));
    await vi.advanceTimersByTimeAsync(500);
    expect(save).toHaveBeenCalledTimes(1);

    autosaver.schedule(createDiagram("Before dispose"));
    autosaver.dispose();
    autosaver.schedule(createDiagram("After dispose"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
