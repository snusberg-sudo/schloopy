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

describe("Viewport Space pan", () => {
  /** keydown(Space) on `target`; returns whether the page's default was prevented. */
  const pressSpace = (target: Element | Window): boolean => !fireEvent.keyDown(target, { code: "Space", key: " " });

  afterEach(() => {
    fireEvent.keyUp(window, { code: "Space", key: " " });
  });

  it("starts pan mode and prevents scrolling when nothing owns Space", () => {
    expect(pressSpace(document.body)).toBe(true);
    expect(screen.getByTestId("canvas").dataset.cursor).toBe("grab");
  });

  it.each([
    ["button", () => document.createElement("button")],
    ["link", () => Object.assign(document.createElement("a"), { href: "#x" })],
    ["role=button", () => Object.assign(document.createElement("div"), { role: "button" })],
    ["summary", () => document.createElement("summary")],
    ["select", () => document.createElement("select")],
    ["input", () => document.createElement("input")],
    ["textarea", () => document.createElement("textarea")],
    [
      "contenteditable",
      () => {
        const el = document.createElement("div");
        el.setAttribute("contenteditable", "true");
        return el;
      },
    ],
    [
      "a child of a button",
      () => {
        const b = document.createElement("button");
        b.append(document.createElement("span"));
        return b;
      },
    ],
  ])("leaves Space to a focused %s", (_name, make) => {
    const el = make();
    document.body.append(el);
    const target = el.firstElementChild ?? el;
    expect(pressSpace(target)).toBe(false);
    expect(screen.getByTestId("canvas").dataset.cursor).toBeUndefined();
    el.remove();
  });
});
