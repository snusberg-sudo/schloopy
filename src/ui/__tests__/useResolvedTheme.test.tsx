import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setSettings } from "../../core/commands";
import { createDiagram } from "../../core/model";
import { useEditor } from "../../store/editorStore";
import { useResolvedTheme } from "../useResolvedTheme";

afterEach(() => {
  cleanup();
});

describe("useResolvedTheme", () => {
  it("resolves auto from prefers-color-scheme and reacts to media changes", () => {
    let matches = false;
    let listener: (() => void) | undefined;
    window.matchMedia = vi.fn(() => ({
      get matches() {
        return matches;
      },
      addEventListener: (_: string, cb: () => void) => {
        listener = cb;
      },
      removeEventListener: () => {
        listener = undefined;
      },
    })) as unknown as typeof window.matchMedia;

    useEditor.getState().loadDiagram(createDiagram("Theme"));
    const { result } = renderHook(() => useResolvedTheme());
    expect(result.current).toBe("light");

    act(() => {
      matches = true;
      listener?.();
    });
    expect(result.current).toBe("dark");

    act(() => {
      useEditor.getState().dispatch((d) => setSettings(d, { theme: "light" }));
    });
    expect(result.current).toBe("light");
  });
});
