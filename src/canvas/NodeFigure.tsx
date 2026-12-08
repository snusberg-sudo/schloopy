import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { IconDefinition, IconHandle, IconOptions } from "../icons/types";
import type { Box } from "./nodePlacement";

/** The options the canvas drives; `onRead` and `onError` are not among them. */
export type FigureOptions = Pick<IconOptions, "intensity" | "play" | "theme" | "label" | "interactive">;

const OPTION_KEYS = ["intensity", "play", "theme", "label", "interactive"] as const;

const boxStyle = (box: Box) => ({ left: box.left, top: box.top, width: box.width, height: box.height });

/** A dashed box naming an icon that is unknown or failed to mount. */
export function FigurePlaceholder({ iconId, box }: { iconId: string; box: Box }) {
  return (
    <div className="node__placeholder" data-placeholder="" style={boxStyle(box)}>
      {iconId}
    </div>
  );
}

/**
 * While `inert`, gives the host tabindex="-1". Focusable figures set tabindex=0
 * on their host as they mount (asynchronously, for the package adapter), and
 * only when the host has no tabindex yet, so the pin waits until the figure has
 * drawn into the host. The figure's own value is remembered and restored when
 * the host stops being inert.
 */
export function useInertFocus(hostRef: RefObject<HTMLDivElement | null>, inert: boolean): void {
  const natural = useRef<string | null>(null);
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !inert) return;
    const pin = () => {
      const value = host.getAttribute("tabindex");
      if (value === "-1") return;
      // Not mounted yet (or just destroyed): leave the figure free to set its own.
      if (value === null && host.childElementCount === 0) {
        natural.current = null;
        return;
      }
      natural.current = value;
      host.setAttribute("tabindex", "-1");
    };
    pin();
    const observer = new MutationObserver(pin);
    observer.observe(host, { attributes: true, attributeFilter: ["tabindex"], childList: true });
    return () => {
      observer.disconnect();
      if (host.getAttribute("tabindex") !== "-1") return;
      if (natural.current === null) host.removeAttribute("tabindex");
      else host.setAttribute("tabindex", natural.current);
    };
  }, [hostRef, inert]);
}

function LiveFigure({
  icon,
  box,
  options,
  onRead,
  onFail,
}: {
  icon: IconDefinition;
  box: Box;
  options: FigureOptions;
  onRead?: (text: string) => void;
  onFail: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handle = useRef<IconHandle | null>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;
  /** The options the figure has now. */
  const sent = useRef<FigureOptions>(options);

  useInertFocus(hostRef, !options.interactive);

  // Mount once (this component is keyed by icon); option changes go through update.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let h: IconHandle;
    try {
      h = icon.mount(host, {
        ...options,
        onRead: (text) => onReadRef.current?.(text),
        onError: onFail,
      });
    } catch (error: unknown) {
      console.error(`Icon "${icon.id}" failed to mount`, error);
      onFail();
      return;
    }
    handle.current = h;
    sent.current = options;
    return () => {
      handle.current = null;
      h.destroy();
    };
    // Deliberately keyed on the icon alone: `options` here are the mount-time
    // options, and later changes are pushed by the effect below.
  }, [icon]);

  const { intensity, play, theme, label, interactive } = options;
  useEffect(() => {
    const h = handle.current;
    if (!h) return;
    const next: FigureOptions = { intensity, play, theme, label, interactive };
    const changed: Partial<IconOptions> = {};
    for (const key of OPTION_KEYS) {
      if (next[key] !== sent.current[key]) Object.assign(changed, { [key]: next[key] });
    }
    sent.current = next;
    if (Object.keys(changed).length > 0) h.update(changed);
  }, [intensity, play, theme, label, interactive]);

  return (
    <div
      ref={hostRef}
      className="node__figure"
      data-figure-host=""
      style={{ ...boxStyle(box), pointerEvents: interactive ? undefined : "none" }}
    />
  );
}

/**
 * One node's live figure. Mounts the icon into its host once and pushes option
 * changes through the handle; if the figure fails, shows the placeholder instead.
 */
export function NodeFigure({
  icon,
  box,
  options,
  onRead,
}: {
  icon: IconDefinition;
  box: Box;
  options: FigureOptions;
  onRead?: (text: string) => void;
}) {
  const [failed, setFailed] = useState<IconDefinition | null>(null);
  if (failed === icon) return <FigurePlaceholder iconId={icon.id} box={box} />;
  return (
    <LiveFigure
      key={icon.id}
      icon={icon}
      box={box}
      options={options}
      onRead={onRead}
      onFail={() => setFailed(icon)}
    />
  );
}
