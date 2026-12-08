import type { Diagram } from "./model";

export const HISTORY_LIMIT = 200;

export type History = { past: Diagram[]; present: Diagram; future: Diagram[] };

export function createHistory(d: Diagram): History {
  return { past: [], present: d, future: [] };
}

/** Record `next` as the new present. The same reference is a no-op. */
export function commit(h: History, next: Diagram): History {
  if (next === h.present) return h;
  const past = [...h.past, h.present];
  return {
    past: past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past,
    present: next,
    future: [],
  };
}

export function undo(h: History): History {
  if (!canUndo(h)) return h;
  return {
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1],
    future: [h.present, ...h.future],
  };
}

export function redo(h: History): History {
  if (!canRedo(h)) return h;
  return {
    past: [...h.past, h.present],
    present: h.future[0],
    future: h.future.slice(1),
  };
}

export const canUndo = (h: History): boolean => h.past.length > 0;
export const canRedo = (h: History): boolean => h.future.length > 0;
