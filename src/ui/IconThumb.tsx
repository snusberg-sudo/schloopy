import { useEffect, useRef, useState, type RefObject } from "react";
import { useInertFocus } from "../canvas/NodeFigure";
import type { IconDefinition, IconHandle } from "../icons/types";

/** Whether the element is on screen (within a small margin). Without IntersectionObserver, always. */
function useVisible(ref: RefObject<HTMLElement | null>): boolean {
  const [visible, setVisible] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setVisible(last.isIntersecting);
      },
      { rootMargin: "64px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return visible;
}

/** A 64 px still of an icon. The figure exists only while the thumbnail is on screen. */
export function IconThumb({ icon, theme }: { icon: IconDefinition; theme: "light" | "dark" }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handle = useRef<IconHandle | null>(null);
  const visible = useVisible(hostRef);
  const [failed, setFailed] = useState(false);

  // Figures that take focus on their own must not add tab stops inside the item.
  useInertFocus(hostRef, true);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !visible || failed) return;
    try {
      handle.current = icon.mount(host, {
        intensity: 0.5,
        play: false,
        theme,
        label: icon.name,
        interactive: false,
        onError: () => setFailed(true),
      });
    } catch (error: unknown) {
      console.error(`Icon "${icon.id}" failed to mount`, error);
      setFailed(true);
      return;
    }
    return () => {
      handle.current?.destroy();
      handle.current = null;
    };
    // Mount-time theme only; later changes go through update below.
  }, [icon, visible, failed]);

  useEffect(() => {
    handle.current?.update({ theme });
  }, [theme]);

  return <div ref={hostRef} className="icon-thumb" aria-hidden="true" />;
}
