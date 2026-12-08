import { hairlinePackageIcon } from "./adapters/hairlinePackage";
import type { IconDefinition } from "./types";

/** The 33 figures exported by @lucasmarkes/hairline, with search tags from their docs. */
const FIGURES: { fn: string; name: string; tags: string[] }[] = [
  { fn: "riffle", name: "Riffle", tags: ["cards", "tray", "deck", "list", "queue"] },
  { fn: "terrain", name: "Terrain", tags: ["pillars", "map", "heatmap", "landscape", "plinth"] },
  { fn: "exploded", name: "Exploded", tags: ["app", "window", "layers", "frontend", "ui", "client"] },
  { fn: "phosphor", name: "Phosphor", tags: ["dots", "matrix", "display", "led", "screen", "signal"] },
  { fn: "slow", name: "Slow", tags: ["conveyor", "belt", "crates", "pipeline", "throttle", "queue", "gate"] },
  { fn: "turntable", name: "Turntable", tags: ["blocks", "spin", "rotate", "carousel", "batch"] },
  { fn: "keyboard", name: "Keyboard", tags: ["keys", "input", "typing", "device"] },
  { fn: "elevator", name: "Elevator", tags: ["floors", "shaft", "lift", "tiers", "scaling"] },
  { fn: "phone", name: "Phone", tags: ["mobile", "device", "client", "layers", "app"] },
  { fn: "laptop", name: "Laptop", tags: ["client", "computer", "device", "notebook", "workstation"] },
  { fn: "terminal", name: "Terminal", tags: ["cli", "shell", "console", "command", "logs", "history"] },
  { fn: "cabinet", name: "Cabinet", tags: ["server", "rack", "blade", "datacenter", "host"] },
  { fn: "branches", name: "Branches", tags: ["git", "commit", "graph", "history", "version", "repo"] },
  { fn: "vault", name: "Vault", tags: ["security", "secrets", "safe", "dial", "bank", "keys"] },
  { fn: "lockers", name: "Lockers", tags: ["storage", "bucket", "slots", "cache", "compartments"] },
  { fn: "loupe", name: "Loupe", tags: ["search", "magnifier", "inspect", "zoom", "find"] },
  { fn: "padlock", name: "Padlock", tags: ["lock", "security", "auth", "shackle", "access"] },
  { fn: "patch", name: "Patch", tags: ["panel", "ports", "cables", "network", "switch", "ethernet"] },
  { fn: "dish", name: "Dish", tags: ["antenna", "satellite", "gimbal", "radio", "signal", "network"] },
  { fn: "router", name: "Router", tags: ["network", "wifi", "gateway", "antenna", "wireless", "modem"] },
  { fn: "sieve", name: "Sieve", tags: ["filter", "mesh", "sort", "pan", "screen"] },
  { fn: "rail", name: "Rail", tags: ["hangers", "garment", "wardrobe", "rack", "clothes"] },
  { fn: "plug", name: "Plug", tags: ["socket", "power", "cord", "connect", "integration", "electric"] },
  { fn: "query", name: "Query", tags: ["question", "help", "search", "ask", "request", "lookup"] },
  { fn: "drawer", name: "Drawer", tags: ["filing", "cabinet", "files", "storage", "archive", "folder"] },
  { fn: "basket", name: "Basket", tags: ["shopping", "cart", "checkout", "ecommerce", "store"] },
  { fn: "plot", name: "Plot", tags: ["chart", "bar", "graph", "analytics", "metrics", "data"] },
  { fn: "hub", name: "Hub", tags: ["tiles", "grid", "links", "network", "topology", "central"] },
  { fn: "relay", name: "Relay", tags: ["hub", "branches", "tree", "path", "hops", "routing"] },
  { fn: "settle", name: "Settle", tags: ["tree", "hub", "layout", "organise", "hierarchy", "links"] },
  { fn: "format", name: "Format", tags: ["lines", "indent", "formatter", "code", "lint", "file"] },
  { fn: "rebuild", name: "Rebuild", tags: ["packages", "dependencies", "tree", "build", "ci", "deps"] },
  { fn: "stack", name: "Stack", tags: ["call", "frames", "trace", "callstack", "layers", "debug"] },
];

export const PACKAGE_ICONS: IconDefinition[] = FIGURES.map(hairlinePackageIcon);
