import { describe, expect, it } from "vitest";
import { createDiagram, type Diagram } from "../model";
import {
  HISTORY_LIMIT,
  canRedo,
  canUndo,
  commit,
  createHistory,
  redo,
  undo,
} from "../history";

const titled = (title: string) => ({ ...createDiagram("x"), title });

describe("history", () => {
  it("starts with nothing to undo or redo", () => {
    const h = createHistory(createDiagram("a"));
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });

  it("commits, undoes and redoes", () => {
    const a = titled("a");
    const b = titled("b");
    let h = commit(createHistory(a), b);
    expect(h.present).toBe(b);
    expect(canUndo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe(a);
    expect(canRedo(h)).toBe(true);
    h = redo(h);
    expect(h.present).toBe(b);
  });

  it("treats committing the same reference as a no-op", () => {
    const h = createHistory(titled("a"));
    expect(commit(h, h.present)).toBe(h);
  });

  it("clears the future on a new commit, so redo is impossible", () => {
    let h = commit(createHistory(titled("a")), titled("b"));
    h = undo(h);
    expect(canRedo(h)).toBe(true);
    h = commit(h, titled("c"));
    expect(canRedo(h)).toBe(false);
    expect(redo(h)).toBe(h);
  });

  it("returns the same history when undo or redo is impossible", () => {
    const h = createHistory(titled("a"));
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });

  it("keeps at most 200 past entries, dropping the oldest", () => {
    const first = titled("0");
    let h = createHistory(first);
    for (let i = 1; i <= 201; i++) h = commit(h, titled(String(i)));
    expect(HISTORY_LIMIT).toBe(200);
    expect(h.past.length).toBe(200);
    expect(h.past[0].title).toBe("1");
    expect(h.past).not.toContain(first);
    expect(h.present.title).toBe("201");
  });

  it("does not mutate its input", () => {
    const past = Object.freeze([]) as unknown as Diagram[];
    const future = Object.freeze([]) as unknown as Diagram[];
    const h = Object.freeze({ past, present: titled("a"), future });
    expect(() => commit(h, titled("b"))).not.toThrow();
    expect(h.past.length).toBe(0);
  });
});
