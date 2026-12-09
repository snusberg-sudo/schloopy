import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ToastContainer } from "../Toast";
import { useToast } from "../toastStore";

beforeEach(() => {
  useToast.getState().clear();
});

afterEach(() => {
  useToast.getState().clear();
  cleanup();
});

describe("ToastContainer", () => {
  it("renders status and alert toasts and lets the user dismiss them", async () => {
    const user = userEvent.setup();
    render(<ToastContainer />);

    act(() => {
      useToast.getState().push({ tone: "info", message: "Saved to my-aws-prod.schloopy.json" });
      useToast.getState().push({ tone: "error", message: "Not a Schloopy diagram file" });
    });

    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Saved to my-aws-prod.schloopy.json");

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Not a Schloopy diagram file");

    const dismissButtons = screen.getAllByRole("button", { name: "Dismiss" });
    expect(dismissButtons).toHaveLength(2);

    await user.click(dismissButtons[0]!);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("alert")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders warning details when multiple warnings are supplied", () => {
    render(<ToastContainer />);

    act(() => {
      useToast.getState().push({
        tone: "warning",
        message: "Opened with 2 warnings",
        details: [
          "Removed connector c1: it pointed at a missing node.",
          "Removed connector c2: it pointed at a missing node.",
        ],
      });
    });

    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Opened with 2 warnings");
    expect(status.textContent).toContain("Removed connector c1");
    expect(status.textContent).toContain("Removed connector c2");
  });
});
