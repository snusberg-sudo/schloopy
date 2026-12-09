import {
  useEffect,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { useIntensityPreview } from "../canvas/nodeRuntime";
import { deleteItems, updateItem, updateUserIcon } from "../core/commands";
import type { Connector, Diagram, DiagramNode, TextLabel, UserIcon, Zone } from "../core/model";
import { findEmbeddedUserIcon, parseUserIconId, resolveDiagramIcon } from "../icons/myIcons";
import { subscribeIcons } from "../icons/registry";
import { usePersistence } from "../persistence/persistenceStore";
import { useEditor } from "../store/editorStore";
import "./Inspector.css";

type SelectedItem =
  | { kind: "node"; item: DiagramNode }
  | { kind: "connector"; item: Connector }
  | { kind: "zone"; item: Zone }
  | { kind: "text"; item: TextLabel };

function findSelectedItem(diagram: Diagram, selection: string[]): SelectedItem | null {
  if (selection.length !== 1) return null;
  const id = selection[0]!;
  const node = diagram.nodes.find((n) => n.id === id);
  if (node) return { kind: "node", item: node };
  const connector = diagram.connectors.find((c) => c.id === id);
  if (connector) return { kind: "connector", item: connector };
  const zone = diagram.zones.find((z) => z.id === id);
  if (zone) return { kind: "zone", item: zone };
  const text = diagram.texts.find((t) => t.id === id);
  if (text) return { kind: "text", item: text };
  return null;
}

const SLIDER_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

function useDraftField(value: string, onCommit: (next: string) => void) {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  const valueRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  const settledRef = useRef(true);
  const skipBlurRef = useRef(false);

  valueRef.current = value;
  onCommitRef.current = onCommit;

  useEffect(() => {
    draftRef.current = value;
    settledRef.current = true;
    setDraft(value);
  }, [value]);

  const commit = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    if (draftRef.current !== valueRef.current) {
      onCommitRef.current(draftRef.current);
    }
  };

  // Commit any dirty, non-escaped draft if the field unmounts before blur (e.g. clicking another canvas item).
  useEffect(
    () => () => {
      if (!settledRef.current && draftRef.current !== valueRef.current) {
        onCommitRef.current(draftRef.current);
      }
    },
    [],
  );

  const onChange = (next: string) => {
    draftRef.current = next;
    settledRef.current = false;
    setDraft(next);
  };

  const commitAndBlur = (el: HTMLElement) => {
    skipBlurRef.current = true;
    commit();
    el.blur();
  };

  const revertAndBlur = (el: HTMLElement) => {
    skipBlurRef.current = true;
    settledRef.current = true;
    draftRef.current = valueRef.current;
    setDraft(valueRef.current);
    el.blur();
  };

  const onBlur = () => {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }
    commit();
  };

  return { draft, onChange, commitAndBlur, revertAndBlur, onBlur };
}

function DraftInput({
  id,
  label,
  value,
  placeholder,
  onCommit,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onCommit: (next: string) => void;
}) {
  const { draft, onChange, commitAndBlur, revertAndBlur, onBlur } = useDraftField(value, onCommit);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitAndBlur(e.currentTarget);
    } else if (e.key === "Escape") {
      e.preventDefault();
      revertAndBlur(e.currentTarget);
    }
  };

  return (
    <div className="inspector__field">
      <label className="inspector__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="inspector__input"
        type="text"
        value={draft}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
    </div>
  );
}

function DraftTextarea({
  id,
  label,
  value,
  placeholder,
  onCommit,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onCommit: (next: string) => void;
}) {
  const { draft, onChange, commitAndBlur, revertAndBlur, onBlur } = useDraftField(value, onCommit);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      commitAndBlur(e.currentTarget);
    } else if (e.key === "Escape") {
      e.preventDefault();
      revertAndBlur(e.currentTarget);
    }
  };

  return (
    <div className="inspector__field">
      <label className="inspector__label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className="inspector__textarea"
        rows={3}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
    </div>
  );
}

function SegmentedField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (next: T) => void;
}) {
  return (
    <div className="inspector__field">
      <span className="inspector__label">{label}</span>
      <div className="inspector__segmented" role="group" aria-label={label}>
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className="inspector__seg-btn"
            aria-pressed={value === opt.value}
            onClick={() => {
              if (opt.value !== value) onChange(opt.value);
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function IntensitySlider({ node }: { node: DiagramNode }) {
  const [draft, setDraft] = useState(node.intensity);
  const draftRef = useRef(node.intensity);
  const pointerActiveRef = useRef(false);
  const keyActiveRef = useRef(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const nodeRef = useRef(node);
  nodeRef.current = node;

  useEffect(() => {
    if (!pointerActiveRef.current && !keyActiveRef.current) {
      draftRef.current = node.intensity;
      setDraft(node.intensity);
    }
  }, [node.intensity]);

  const commit = (val: number) => {
    const rounded = Math.round(val * 100) / 100;
    useIntensityPreview.getState().clearPreview();
    if (rounded !== nodeRef.current.intensity) {
      useEditor.getState().dispatch((d) => updateItem(d, nodeRef.current.id, { intensity: rounded }));
    }
  };

  useEffect(
    () => () => {
      cleanupRef.current?.();
      useIntensityPreview.getState().clearPreview();
    },
    [],
  );

  const endPointer = () => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    cleanupRef.current?.();
    cleanupRef.current = null;
    commit(draftRef.current);
  };

  const onPointerDown = () => {
    pointerActiveRef.current = true;
    cleanupRef.current?.();
    const onRelease = () => endPointer();
    window.addEventListener("pointerup", onRelease, { once: true });
    window.addEventListener("pointercancel", onRelease, { once: true });
    cleanupRef.current = () => {
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
    };
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (SLIDER_KEYS.has(e.key)) keyActiveRef.current = true;
  };

  const onKeyUp = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!keyActiveRef.current || !SLIDER_KEYS.has(e.key)) return;
    keyActiveRef.current = false;
    commit(draftRef.current);
  };

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    draftRef.current = next;
    setDraft(next);
    if (pointerActiveRef.current || keyActiveRef.current) {
      useIntensityPreview.getState().setPreview(node.id, next);
    } else {
      commit(next);
    }
  };

  const onBlur = () => {
    if (pointerActiveRef.current) {
      endPointer();
    } else if (keyActiveRef.current) {
      keyActiveRef.current = false;
      commit(draftRef.current);
    }
  };

  return (
    <div className="inspector__field">
      <div className="inspector__label-row">
        <label className="inspector__label" htmlFor="inspector-node-intensity">
          Intensity
        </label>
        <span className="inspector__value">{draft.toFixed(2)}</span>
      </div>
      <input
        id="inspector-node-intensity"
        className="inspector__range"
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={draft}
        onPointerDown={onPointerDown}
        onPointerUp={endPointer}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onChange={onChange}
        onBlur={onBlur}
      />
    </div>
  );
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function NumericField({
  id,
  label,
  value,
  min,
  max,
  step,
  integer,
  onCommit,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  integer?: boolean;
  onCommit: (next: number) => boolean;
}) {
  const formatted = String(value);
  const [draft, setDraft] = useState(formatted);
  const draftRef = useRef(formatted);
  const valueRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  const settledRef = useRef(true);
  const skipBlurRef = useRef(false);

  valueRef.current = value;
  onCommitRef.current = onCommit;

  useEffect(() => {
    const str = String(value);
    draftRef.current = str;
    settledRef.current = true;
    setDraft(str);
  }, [value]);

  const revert = () => {
    const str = String(valueRef.current);
    draftRef.current = str;
    settledRef.current = true;
    setDraft(str);
  };

  const commit = () => {
    if (settledRef.current) return;
    settledRef.current = true;
    const raw = draftRef.current.trim();
    if (raw === "") {
      revert();
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      revert();
      return;
    }
    const normalized = integer
      ? clamp(Math.round(parsed), min, max)
      : Math.round(clamp(parsed, min, max) * 100) / 100;
    if (normalized === valueRef.current) {
      revert();
      return;
    }
    const accepted = onCommitRef.current(normalized);
    if (!accepted) {
      revert();
    } else {
      const str = String(normalized);
      draftRef.current = str;
      setDraft(str);
    }
  };

  useEffect(
    () => () => {
      if (!settledRef.current) {
        commit();
      }
    },
    [],
  );

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      skipBlurRef.current = true;
      commit();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      skipBlurRef.current = true;
      revert();
      e.currentTarget.blur();
    }
  };

  const onBlur = () => {
    if (skipBlurRef.current) {
      skipBlurRef.current = false;
      return;
    }
    commit();
  };

  return (
    <div className="inspector__field">
      <label className="inspector__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="inspector__input inspector__input--num"
        type="number"
        inputMode={integer ? "numeric" : "decimal"}
        min={min}
        max={max}
        step={step}
        value={draft}
        onChange={(e) => {
          draftRef.current = e.target.value;
          settledRef.current = false;
          setDraft(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
    </div>
  );
}

function UserIconCalibration({ userIcon }: { userIcon: UserIcon }) {
  const dispatch = useEditor((s) => s.dispatch);
  const [overlapHint, setOverlapHint] = useState(false);

  const apply = (nextIcon: UserIcon): boolean => {
    const ok = dispatch((d, ctx) => updateUserIcon(d, ctx, nextIcon));
    if (!ok) {
      setOverlapHint(true);
      return false;
    }
    setOverlapHint(false);
    void usePersistence.getState().updateMyIcon(nextIcon);
    return true;
  };

  return (
    <div className="inspector__section">
      <h3 className="inspector__section-title">Calibration</h3>
      <NumericField
        id="inspector-user-scale"
        label="Scale"
        value={userIcon.calibration.scale}
        min={0.1}
        max={5}
        step={0.05}
        onCommit={(scale) => apply({ ...userIcon, calibration: { ...userIcon.calibration, scale } })}
      />
      <div className="inspector__row">
        <NumericField
          id="inspector-user-dx"
          label="Offset X"
          value={userIcon.calibration.dx}
          min={-500}
          max={500}
          step={1}
          onCommit={(dx) => apply({ ...userIcon, calibration: { ...userIcon.calibration, dx } })}
        />
        <NumericField
          id="inspector-user-dy"
          label="Offset Y"
          value={userIcon.calibration.dy}
          min={-500}
          max={500}
          step={1}
          onCommit={(dy) => apply({ ...userIcon, calibration: { ...userIcon.calibration, dy } })}
        />
      </div>
      <div className="inspector__row">
        <NumericField
          id="inspector-user-w"
          label="Footprint width"
          value={userIcon.footprint.w}
          min={1}
          max={12}
          step={1}
          integer
          onCommit={(w) => apply({ ...userIcon, footprint: { ...userIcon.footprint, w } })}
        />
        <NumericField
          id="inspector-user-h"
          label="Footprint height"
          value={userIcon.footprint.h}
          min={1}
          max={12}
          step={1}
          integer
          onCommit={(h) => apply({ ...userIcon, footprint: { ...userIcon.footprint, h } })}
        />
      </div>
      {overlapHint ? (
        <span className="inspector__hint inspector__hint--danger" role="status">
          Footprint overlaps another node
        </span>
      ) : null}
    </div>
  );
}

function NodeInspector({ node, diagram }: { node: DiagramNode; diagram: Diagram }) {
  const dispatch = useEditor((s) => s.dispatch);
  const myIcons = usePersistence((s) => s.myIcons);
  const [, iconsChanged] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeIcons(iconsChanged), []);

  const icon = resolveDiagramIcon(diagram, node.iconId);
  const rawUserId = parseUserIconId(node.iconId);
  const userIcon =
    rawUserId !== null
      ? (findEmbeddedUserIcon(diagram, node.iconId) ?? myIcons.find((u) => u.id === rawUserId))
      : undefined;
  const stillAll = diagram.settings.stillAll;

  return (
    <>
      <header className="inspector__header">
        <h2 className="inspector__heading">Node</h2>
        {icon ? <span className="inspector__meta">{icon.name}</span> : null}
      </header>
      <DraftInput
        id="inspector-node-label"
        label="Label"
        value={node.label ?? ""}
        placeholder={icon?.name ?? node.iconId}
        onCommit={(raw) => {
          const next = raw.trim() === "" ? undefined : raw;
          dispatch((d) => updateItem(d, node.id, { label: next }));
        }}
      />
      <DraftTextarea
        id="inspector-node-description"
        label="Description"
        value={node.description ?? ""}
        placeholder="Notes shown in View mode"
        onCommit={(raw) => {
          const next = raw.trim() === "" ? undefined : raw;
          dispatch((d) => updateItem(d, node.id, { description: next }));
        }}
      />
      {icon?.kind !== "static" ? (
        <>
          <IntensitySlider node={node} />
          <div className="inspector__field">
            <div className="inspector__switch-row">
              <span className="inspector__label" id="inspector-node-play-label">
                Play
              </span>
              <button
                type="button"
                role="switch"
                className="inspector__switch"
                aria-labelledby="inspector-node-play-label"
                aria-checked={node.play}
                onClick={() => dispatch((d) => updateItem(d, node.id, { play: !node.play }))}
              >
                <span className="inspector__switch-thumb" aria-hidden="true" />
              </button>
            </div>
            {stillAll && node.play ? <span className="inspector__hint">Paused while Still all is on</span> : null}
          </div>
        </>
      ) : null}
      {userIcon ? <UserIconCalibration userIcon={userIcon} /> : null}
    </>
  );
}

function ConnectorInspector({ connector }: { connector: Connector }) {
  const dispatch = useEditor((s) => s.dispatch);

  return (
    <>
      <header className="inspector__header">
        <h2 className="inspector__heading">Connector</h2>
      </header>
      <SegmentedField
        label="Style"
        value={connector.style}
        options={[
          { value: "solid", label: "Solid" },
          { value: "dashed", label: "Dashed" },
        ]}
        onChange={(style) => dispatch((d) => updateItem(d, connector.id, { style }))}
      />
      <SegmentedField
        label="Flow"
        value={connector.flow}
        options={[
          { value: "none", label: "None" },
          { value: "forward", label: "Forward" },
          { value: "backward", label: "Backward" },
        ]}
        onChange={(flow) => dispatch((d) => updateItem(d, connector.id, { flow }))}
      />
      <DraftInput
        id="inspector-connector-label"
        label="Label"
        value={connector.label ?? ""}
        placeholder="Optional label"
        onCommit={(raw) => {
          const next = raw.trim() === "" ? undefined : raw;
          dispatch((d) => updateItem(d, connector.id, { label: next }));
        }}
      />
    </>
  );
}

function ZoneInspector({ zone }: { zone: Zone }) {
  const dispatch = useEditor((s) => s.dispatch);

  return (
    <>
      <header className="inspector__header">
        <h2 className="inspector__heading">Zone</h2>
      </header>
      <DraftInput
        id="inspector-zone-label"
        label="Label"
        value={zone.label ?? ""}
        placeholder="Zone name"
        onCommit={(raw) => {
          const next = raw.trim() === "" ? undefined : raw;
          dispatch((d) => updateItem(d, zone.id, { label: next }));
        }}
      />
      <SegmentedField
        label="Tone"
        value={zone.tone}
        options={[
          { value: "neutral", label: "Neutral" },
          { value: "accent", label: "Accent" },
        ]}
        onChange={(tone) => dispatch((d) => updateItem(d, zone.id, { tone }))}
      />
    </>
  );
}

function TextInspector({ label }: { label: TextLabel }) {
  const dispatch = useEditor((s) => s.dispatch);

  return (
    <>
      <header className="inspector__header">
        <h2 className="inspector__heading">Text</h2>
      </header>
      <DraftInput
        id="inspector-text-content"
        label="Text"
        value={label.text}
        onCommit={(raw) => {
          const trimmed = raw.trim();
          if (trimmed === "") {
            dispatch((d) => deleteItems(d, [label.id]));
          } else {
            dispatch((d) => updateItem(d, label.id, { text: trimmed }));
          }
        }}
      />
      <SegmentedField
        label="Size"
        value={label.size}
        options={[
          { value: "s", label: "Small" },
          { value: "m", label: "Medium" },
          { value: "l", label: "Large" },
        ]}
        onChange={(size) => dispatch((d) => updateItem(d, label.id, { size }))}
      />
    </>
  );
}

/** Floating right panel in edit mode: inspects and edits the single selected item. */
export function Inspector() {
  const diagram = useEditor((s) => s.history.present);
  const selection = useEditor((s) => s.selection);
  const mode = useEditor((s) => s.mode);
  const selected = findSelectedItem(diagram, selection);
  const visible = mode === "edit" && selected !== null;

  return (
    <aside
      className="inspector"
      aria-label="Inspector"
      data-hidden={!visible ? "true" : undefined}
      aria-hidden={!visible || undefined}
      inert={!visible || undefined}
    >
      {selected ? (
        <div key={selected.item.id} className="inspector__body">
          {selected.kind === "node" && (
            <NodeInspector node={selected.item} diagram={diagram} />
          )}
          {selected.kind === "connector" && <ConnectorInspector connector={selected.item} />}
          {selected.kind === "zone" && <ZoneInspector zone={selected.item} />}
          {selected.kind === "text" && <TextInspector label={selected.item} />}
        </div>
      ) : null}
    </aside>
  );
}
