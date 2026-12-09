import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDiagram, type Diagram, type UserIcon } from "../../core/model";
import { resetPersistenceForTests, usePersistence } from "../../persistence/persistenceStore";
import { useEditor } from "../../store/editorStore";
import { Inspector } from "../Inspector";

function seed(extra: Partial<Diagram> = {}) {
  const base = createDiagram("Test");
  useEditor.getState().loadDiagram({
    ...base,
    nodes: [
      {
        id: "n1",
        iconId: "hairline/router",
        tile: { x: 0, y: 0 },
        label: "Edge router",
        description: "Handles ingress",
        intensity: 0.5,
        play: false,
      },
      {
        id: "n2",
        iconId: "hairline/cabinet",
        tile: { x: 4, y: 0 },
        intensity: 0.5,
        play: false,
      },
    ],
    connectors: [
      {
        id: "c1",
        from: { nodeId: "n1" },
        to: { nodeId: "n2" },
        waypoints: [],
        style: "solid",
        flow: "none",
        label: "HTTP",
      },
    ],
    zones: [{ id: "z1", from: { x: 0, y: 0 }, to: { x: 3, y: 3 }, label: "DMZ", tone: "neutral" }],
    texts: [{ id: "t1", tile: { x: 2, y: 2 }, text: "Public", size: "m" }],
    ...extra,
  });
  useEditor.getState().setMode("edit");
}

const editor = () => useEditor.getState();

beforeEach(() => {
  resetPersistenceForTests();
  seed();
});

afterEach(() => {
  cleanup();
});

describe("Inspector visibility", () => {
  it("is hidden when nothing or multiple items are selected, and in view mode", () => {
    render(<Inspector />);
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();

    act(() => editor().select(["n1", "n2"]));
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();

    act(() => editor().select(["n1"]));
    expect(screen.getByRole("complementary", { name: "Inspector" })).toBeTruthy();

    act(() => editor().setMode("view"));
    expect(screen.queryByRole("complementary", { name: "Inspector" })).toBeNull();
  });
});

describe("Inspector for a node", () => {
  beforeEach(() => {
    act(() => editor().select(["n1"]));
  });

  it("commits label edits on Enter or blur as one undo step, skips no-ops, and reverts on Escape", async () => {
    const user = userEvent.setup();
    render(<Inspector />);
    const input = screen.getByLabelText("Label") as HTMLInputElement;
    expect(input.value).toBe("Edge router");

    // Focus and blur unchanged: no history entry.
    await user.click(input);
    await user.tab();
    expect(editor().history.past).toHaveLength(0);

    // Edit and press Enter: commits once and blurs.
    await user.clear(input);
    await user.type(input, "Core router{Enter}");
    expect(editor().history.present.nodes[0]!.label).toBe("Core router");
    expect(editor().history.past).toHaveLength(1);
    expect(document.activeElement).not.toBe(input);

    // Edit and press Escape: reverts without committing.
    await user.click(input);
    await user.type(input, " discarded");
    await user.keyboard("{Escape}");
    expect(input.value).toBe("Core router");
    expect(editor().history.past).toHaveLength(1);
  });

  it("commits description on blur or Cmd/Ctrl+Enter while plain Enter inserts a newline", async () => {
    const user = userEvent.setup();
    render(<Inspector />);
    const area = screen.getByLabelText("Description") as HTMLTextAreaElement;
    expect(area.value).toBe("Handles ingress");

    await user.click(area);
    await user.keyboard("{End}{Enter}Line 2");
    expect(area.value).toBe("Handles ingress\nLine 2");
    expect(editor().history.past).toHaveLength(0);

    fireEvent.blur(area);
    expect(editor().history.present.nodes[0]!.description).toBe("Handles ingress\nLine 2");
    expect(editor().history.past).toHaveLength(1);
  });

  it("commits intensity slider as one undo step on pointer release", () => {
    render(<Inspector />);
    const slider = screen.getByLabelText("Intensity") as HTMLInputElement;
    expect(slider.min).toBe("0");
    expect(slider.max).toBe("1");
    expect(slider.step).toBe("0.05");

    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: "0.7" } });
    fireEvent.change(slider, { target: { value: "0.85" } });
    expect(editor().history.past).toHaveLength(0);
    expect(editor().history.present.nodes[0]!.intensity).toBe(0.5);

    fireEvent.pointerUp(window);
    expect(editor().history.present.nodes[0]!.intensity).toBe(0.85);
    expect(editor().history.past).toHaveLength(1);
  });

  it("toggles Play as one undo step", async () => {
    const user = userEvent.setup();
    render(<Inspector />);
    const sw = screen.getByRole("switch", { name: "Play" });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    await user.click(sw);
    expect(editor().history.present.nodes[0]!.play).toBe(true);
    expect(editor().history.past).toHaveLength(1);
  });

  it("commits uncommitted label and description drafts when selection changes before blur", async () => {
    const user = userEvent.setup();
    render(<Inspector />);

    // Edit Label without blurring, then switch selection to n2 (as pointerdown on canvas does).
    const labelInput = screen.getByLabelText("Label") as HTMLInputElement;
    await user.clear(labelInput);
    await user.type(labelInput, "Core gateway");
    expect(editor().history.present.nodes[0]!.label).toBe("Edge router");

    act(() => editor().select(["n2"]));
    expect(editor().history.present.nodes[0]!.label).toBe("Core gateway");
    expect(editor().history.past).toHaveLength(1);

    // Select n1 again, edit Description without blurring, then clear selection.
    act(() => editor().select(["n1"]));
    const descArea = screen.getByLabelText("Description") as HTMLTextAreaElement;
    await user.click(descArea);
    await user.keyboard("{End}{Enter}Port 443");

    act(() => editor().clearSelection());
    expect(editor().history.present.nodes[0]!.description).toBe("Handles ingress\nPort 443");
    expect(editor().history.past).toHaveLength(2);

    // Pressing Escape reverts and must NOT commit when selection later changes.
    act(() => editor().select(["n1"]));
    const labelAgain = screen.getByLabelText("Label") as HTMLInputElement;
    await user.click(labelAgain);
    await user.type(labelAgain, " discarded");
    await user.keyboard("{Escape}");
    act(() => editor().select(["n2"]));
    expect(editor().history.present.nodes[0]!.label).toBe("Core gateway");
    expect(editor().history.past).toHaveLength(2);
  });
});

describe("Inspector for connector, zone and text", () => {
  it("edits connector style, flow and label", async () => {
    const user = userEvent.setup();
    act(() => editor().select(["c1"]));
    render(<Inspector />);

    await user.click(screen.getByRole("button", { name: "Dashed" }));
    expect(editor().history.present.connectors[0]!.style).toBe("dashed");

    await user.click(screen.getByRole("button", { name: "Forward" }));
    expect(editor().history.present.connectors[0]!.flow).toBe("forward");

    const label = screen.getByLabelText("Label");
    await user.clear(label);
    await user.type(label, "TLS{Enter}");
    expect(editor().history.present.connectors[0]!.label).toBe("TLS");
  });

  it("edits zone label and tone", async () => {
    const user = userEvent.setup();
    act(() => editor().select(["z1"]));
    render(<Inspector />);

    const label = screen.getByLabelText("Label");
    await user.clear(label);
    await user.type(label, "Private{Enter}");
    expect(editor().history.present.zones[0]!.label).toBe("Private");

    await user.click(screen.getByRole("button", { name: "Accent" }));
    expect(editor().history.present.zones[0]!.tone).toBe("accent");
  });

  it("edits text label content and size, and deletes if cleared empty", async () => {
    const user = userEvent.setup();
    act(() => editor().select(["t1"]));
    render(<Inspector />);

    const textInput = screen.getByLabelText("Text");
    await user.clear(textInput);
    await user.type(textInput, "Edge VPC{Enter}");
    expect(editor().history.present.texts[0]!.text).toBe("Edge VPC");

    await user.click(screen.getByRole("button", { name: "Large" }));
    expect(editor().history.present.texts[0]!.size).toBe("l");

    await user.clear(textInput);
    await user.keyboard("{Enter}");
    expect(editor().history.present.texts).toHaveLength(0);
  });
});

describe("Inspector for a user SVG icon node", () => {
  const userIcon: UserIcon = {
    id: "custom1",
    name: "Gateway",
    svgDataUrl: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0Lz48L3N2Zz4=",
    footprint: { w: 2, h: 2 },
    calibration: { scale: 1, dx: 0, dy: 0 },
  };

  it("edits calibration and footprint, updating both embedded copy (undoable) and My icons, and refuses overlaps", async () => {
    const user = userEvent.setup();
    await usePersistence.getState().addMyIcon(userIcon);
    seed({
      nodes: [
        { id: "u-node", iconId: "user/custom1", tile: { x: 0, y: 0 }, intensity: 0.5, play: false },
        { id: "blocker", iconId: "hairline/router", tile: { x: 3, y: 0 }, intensity: 0.5, play: false },
      ],
      userIcons: [userIcon],
    });
    act(() => editor().select(["u-node"]));
    render(<Inspector />);

    // Static user icon hides animation controls and shows Calibration.
    expect(screen.queryByLabelText("Intensity")).toBeNull();
    const scaleInput = screen.getByLabelText("Scale") as HTMLInputElement;
    const dxInput = screen.getByLabelText("Offset X") as HTMLInputElement;
    const dyInput = screen.getByLabelText("Offset Y") as HTMLInputElement;
    const wInput = screen.getByLabelText("Footprint width") as HTMLInputElement;
    const hInput = screen.getByLabelText("Footprint height") as HTMLInputElement;

    await user.clear(scaleInput);
    await user.type(scaleInput, "1.35{Enter}");
    await user.clear(dxInput);
    await user.type(dxInput, "12{Enter}");
    await user.clear(dyInput);
    await user.type(dyInput, "-8{Enter}");
    await user.clear(wInput);
    await user.type(wInput, "3{Enter}");
    await user.clear(hInput);
    await user.type(hInput, "4{Enter}");

    const embedded = editor().history.present.userIcons[0]!;
    expect(embedded.calibration).toEqual({ scale: 1.35, dx: 12, dy: -8 });
    expect(embedded.footprint).toEqual({ w: 3, h: 4 });
    expect(usePersistence.getState().myIcons[0]?.calibration).toEqual({ scale: 1.35, dx: 12, dy: -8 });
    expect(usePersistence.getState().myIcons[0]?.footprint).toEqual({ w: 3, h: 4 });

    // Growing width to 4 would overlap blocker at (3, 0) -> refused with hint and reverted.
    await user.clear(wInput);
    await user.type(wInput, "4{Enter}");
    expect(editor().history.present.userIcons[0]!.footprint.w).toBe(3);
    expect(wInput.value).toBe("3");
    expect(screen.getByRole("status").textContent).toBe("Footprint overlaps another node");

    // Undo reverts the last embedded calibration/footprint edit.
    act(() => editor().undo());
    expect(editor().history.present.userIcons[0]!.footprint.h).toBe(2);
  });

  it("does not overwrite a different-content My icon when calibrating a colliding embedded icon", async () => {
    const user = userEvent.setup();
    const myOwnIcon: UserIcon = {
      id: "shared-id",
      name: "My own",
      svgDataUrl: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxyZWN0Lz48L3N2Zz4=",
      footprint: { w: 2, h: 2 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    };
    const embeddedOtherIcon: UserIcon = {
      id: "shared-id",
      name: "Imported other",
      svgDataUrl: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxjaXJjbGUvPjwvc3ZnPg==",
      footprint: { w: 2, h: 2 },
      calibration: { scale: 1, dx: 0, dy: 0 },
    };
    await usePersistence.getState().addMyIcon(myOwnIcon);
    seed({
      nodes: [{ id: "u-node", iconId: "user/shared-id", tile: { x: 0, y: 0 }, intensity: 0.5, play: false }],
      userIcons: [embeddedOtherIcon],
    });
    act(() => editor().select(["u-node"]));
    render(<Inspector />);

    const scaleInput = screen.getByLabelText("Scale") as HTMLInputElement;
    await user.clear(scaleInput);
    await user.type(scaleInput, "1.5{Enter}");

    // Embedded copy in diagram updated.
    expect(editor().history.present.userIcons[0]?.calibration.scale).toBe(1.5);
    expect(editor().history.present.userIcons[0]?.svgDataUrl).toBe(embeddedOtherIcon.svgDataUrl);

    // Colliding My icon with different SVG content remains untouched.
    const stored = usePersistence.getState().myIcons.find((u) => u.id === "shared-id");
    expect(stored).toEqual(myOwnIcon);
  });
});
