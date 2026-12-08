/**
 * The figure clock: a gate on the global requestAnimationFrame that lets the
 * canvas pause every Hairline figure at once.
 *
 * Hairline runs all figures on one shared loop that calls the global
 * `requestAnimationFrame` each frame, and `play: false` does not stop Phosphor
 * or Slow, which animate on their own. So the canvas pauses figures by holding
 * that loop (perf spike, decision d): `installFigureClock()` wraps the global
 * functions, and while `setFiguresHeld(true)` is in force every callback
 * requested through them is held, then run on the first frame after release.
 * Hairline clamps its frame delta to 50 ms, so figures resume without a jump.
 *
 * Every call through the global function is treated as figure work. App code
 * that needs its own frame loop must use `nativeRaf` / `nativeCancelRaf`,
 * which bypass the gate.
 */

/** The browser's own requestAnimationFrame, captured before wrapping. */
export const nativeRaf: (cb: FrameRequestCallback) => number = window.requestAnimationFrame.bind(window);
/** The browser's own cancelAnimationFrame, captured before wrapping. */
export const nativeCancelRaf: (id: number) => void = window.cancelAnimationFrame.bind(window);

/** Ids handed out for held callbacks; far above what browsers hand out. */
let nextHeldId = 0x40000000;
/** Held id -> callback, while held. */
const held = new Map<number, FrameRequestCallback>();
/** Held id -> native id, for callbacks released but not yet run (so cancel still works). */
const released = new Map<number, number>();
let isHeld = false;
let installed = false;

/** Wraps the global requestAnimationFrame / cancelAnimationFrame. Idempotent. */
export function installFigureClock(): void {
  if (installed) return;
  installed = true;
  window.requestAnimationFrame = (cb) => {
    if (!isHeld) return nativeRaf(cb);
    const id = nextHeldId++;
    held.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    if (held.delete(id)) return;
    const nativeId = released.get(id);
    if (nativeId !== undefined) {
      released.delete(id);
      nativeCancelRaf(nativeId);
      return;
    }
    nativeCancelRaf(id);
  };
}

/** Hold (true) or release (false) figure frames. Released callbacks run on the next frame. */
export function setFiguresHeld(next: boolean): void {
  if (next === isHeld) return;
  isHeld = next;
  if (isHeld) return;
  const due = [...held];
  held.clear();
  for (const [id, cb] of due) {
    released.set(
      id,
      nativeRaf((t) => {
        released.delete(id);
        cb(t);
      }),
    );
  }
}
