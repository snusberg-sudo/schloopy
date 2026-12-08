import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A hand-driven requestAnimationFrame: callbacks run only when flush() is called. */
function fakeRaf() {
  let next = 1;
  const queue = new Map<number, FrameRequestCallback>();
  return {
    raf: vi.fn((cb: FrameRequestCallback) => {
      queue.set(next, cb);
      return next++;
    }),
    cancel: vi.fn((id: number) => {
      queue.delete(id);
    }),
    flush(t = 16) {
      const due = [...queue.values()];
      queue.clear();
      for (const cb of due) cb(t);
    },
    get size() {
      return queue.size;
    },
  };
}

type Clock = typeof import("../figureClock");

let fake: ReturnType<typeof fakeRaf>;
let clock: Clock;
const originalRaf = window.requestAnimationFrame;
const originalCancel = window.cancelAnimationFrame;

beforeEach(async () => {
  fake = fakeRaf();
  window.requestAnimationFrame = fake.raf;
  window.cancelAnimationFrame = fake.cancel;
  vi.resetModules();
  clock = await import("../figureClock");
});

afterEach(() => {
  window.requestAnimationFrame = originalRaf;
  window.cancelAnimationFrame = originalCancel;
});

describe("figureClock", () => {
  it("captures the native requestAnimationFrame before wrapping it", () => {
    clock.installFigureClock();
    expect(window.requestAnimationFrame).not.toBe(fake.raf);
    const cb = vi.fn();
    clock.nativeRaf(cb);
    expect(fake.raf).toHaveBeenCalledTimes(1);
    fake.flush();
    expect(cb).toHaveBeenCalledWith(16);
  });

  it("passes figure frames straight through while not held", () => {
    clock.installFigureClock();
    const cb = vi.fn();
    const id = window.requestAnimationFrame(cb);
    fake.flush(32);
    expect(cb).toHaveBeenCalledWith(32);
    expect(typeof id).toBe("number");
  });

  it("is idempotent: installing twice wraps once", () => {
    clock.installFigureClock();
    const wrapped = window.requestAnimationFrame;
    clock.installFigureClock();
    expect(window.requestAnimationFrame).toBe(wrapped);
  });

  it("holds figure callbacks while held and runs them on release", () => {
    clock.installFigureClock();
    clock.setFiguresHeld(true);
    const cb = vi.fn();
    window.requestAnimationFrame(cb);
    expect(fake.size).toBe(0);
    fake.flush();
    expect(cb).not.toHaveBeenCalled();

    clock.setFiguresHeld(false);
    fake.flush(48);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(48);
  });

  it("does not hold the app's own frames requested through nativeRaf", () => {
    clock.installFigureClock();
    clock.setFiguresHeld(true);
    const cb = vi.fn();
    clock.nativeRaf(cb);
    fake.flush();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("cancels a held callback by its id", () => {
    clock.installFigureClock();
    clock.setFiguresHeld(true);
    const cb = vi.fn();
    const id = window.requestAnimationFrame(cb);
    window.cancelAnimationFrame(id);
    clock.setFiguresHeld(false);
    fake.flush();
    expect(cb).not.toHaveBeenCalled();
  });

  it("cancels a released callback by its held id before it runs", () => {
    clock.installFigureClock();
    clock.setFiguresHeld(true);
    const cb = vi.fn();
    const id = window.requestAnimationFrame(cb);
    clock.setFiguresHeld(false);
    window.cancelAnimationFrame(id);
    fake.flush();
    expect(cb).not.toHaveBeenCalled();
  });

  it("cancels an unheld callback through the native cancel", () => {
    clock.installFigureClock();
    const cb = vi.fn();
    const id = window.requestAnimationFrame(cb);
    window.cancelAnimationFrame(id);
    fake.flush();
    expect(cb).not.toHaveBeenCalled();
    expect(fake.cancel).toHaveBeenCalledWith(id);
  });

  it("holding twice or releasing twice is harmless", () => {
    clock.installFigureClock();
    clock.setFiguresHeld(true);
    clock.setFiguresHeld(true);
    const cb = vi.fn();
    window.requestAnimationFrame(cb);
    clock.setFiguresHeld(false);
    clock.setFiguresHeld(false);
    fake.flush();
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
