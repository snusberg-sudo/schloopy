import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDiagram } from "../../core/model";
import { useEditor } from "../../store/editorStore";
import { Viewport } from "../Viewport";

const interacting = () => useEditor.getState().interacting;

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom has no pointer capture.
  Element.prototype.setPointerCapture = vi.fn();
  useEditor.getState().loadDiagram(createDiagram("Test"));
  useEditor.getState().setInteracting(false);
  render(<Viewport />);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (Element.prototype as Partial<Element>).setPointerCapture;
});

describe("Viewport interacting flag", () => {
  it("is true during a middle-button pan, from pointerdown to pointerup", () => {
    const canvas = screen.getByTestId("canvas");
    expect(interacting()).toBe(false);
    fireEvent.pointerDown(canvas, { button: 1, pointerId: 1, clientX: 10, clientY: 10 });
    expect(interacting()).toBe(true);
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 40, clientY: 30 });
    expect(interacting()).toBe(true);
    fireEvent.pointerUp(canvas, { button: 1, pointerId: 1, clientX: 40, clientY: 30 });
    expect(interacting()).toBe(false);
  });

  it("stays true after wheel events until 150 ms after the last one", () => {
    const canvas = screen.getByTestId("canvas");
    fireEvent.wheel(canvas, { deltaY: -100 });
    expect(interacting()).toBe(true);
    act(() => vi.advanceTimersByTime(100));
    fireEvent.wheel(canvas, { deltaY: -100 });
    act(() => vi.advanceTimersByTime(149));
    expect(interacting()).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(interacting()).toBe(false);
  });
});
