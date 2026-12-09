import type { UserIcon } from "../../core/model";
import type { IconDefinition, IconHandle, IconOptions } from "../types";

/**
 * Adapts a static user-supplied SVG (`UserIcon`) to the uniform `IconDefinition` contract.
 * Always renders strictly inside an `<img>` element so any `<script>` or `onload` inside
 * the SVG document can never execute.
 */
export function staticSvgIcon(u: UserIcon): IconDefinition {
  return {
    id: `user/${u.id}`,
    name: u.name,
    pack: "user",
    tags: [u.name.toLowerCase(), "user", "custom"],
    kind: "static",
    footprint: u.footprint,
    calibration: u.calibration,
    mount(host: HTMLElement, opts: IconOptions): IconHandle {
      const img = document.createElement("img");
      img.src = u.svgDataUrl;
      img.alt = opts.label || u.name;
      img.draggable = false;
      img.style.width = "100%";
      img.style.height = "100%";
      img.style.objectFit = "contain";
      img.style.display = "block";
      img.style.pointerEvents = "none";
      img.style.userSelect = "none";
      img.onerror = () => {
        opts.onError?.(new Error(`Failed to load SVG icon "${u.name}"`));
      };

      host.replaceChildren(img);

      return {
        update(next: Partial<IconOptions>) {
          if (next.label !== undefined) {
            img.alt = next.label || u.name;
          }
        },
        destroy() {
          img.onerror = null;
          img.remove();
        },
      };
    },
  };
}
