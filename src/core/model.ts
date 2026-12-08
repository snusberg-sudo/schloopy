import { nanoid } from "nanoid";
import type { Size, Tile } from "./geometry";

export type Calibration = { scale: number; dx: number; dy: number };

export type UserIcon = {
  id: string;
  name: string;
  svgDataUrl: string;
  footprint: Size;
  calibration: Calibration;
};

export type DiagramNode = {
  id: string;
  iconId: string;
  tile: Tile;
  label?: string;
  description?: string;
  intensity: number;
  play: boolean;
};

export type Connector = {
  id: string;
  from: { nodeId: string };
  to: { nodeId: string };
  /** Optional user-added bends, in tile coordinates. */
  waypoints: Tile[];
  style: "solid" | "dashed";
  flow: "none" | "forward" | "backward";
  label?: string;
};

export type Zone = {
  id: string;
  from: Tile;
  to: Tile;
  label?: string;
  tone: "neutral" | "accent";
};

export type TextLabel = {
  id: string;
  tile: Tile;
  text: string;
  size: "s" | "m" | "l";
};

export type Diagram = {
  schemaVersion: 1;
  id: string;
  title: string;
  nodes: DiagramNode[];
  connectors: Connector[];
  zones: Zone[];
  texts: TextLabel[];
  userIcons: UserIcon[];
  settings: { theme: "light" | "dark" | "auto"; stillAll: boolean };
  view: { panX: number; panY: number; zoom: number };
};

export function newId(): string {
  return nanoid();
}

export function createDiagram(title: string): Diagram {
  return {
    schemaVersion: 1,
    id: newId(),
    title,
    nodes: [],
    connectors: [],
    zones: [],
    texts: [],
    userIcons: [],
    settings: { theme: "auto", stillAll: false },
    view: { panX: 0, panY: 0, zoom: 1 },
  };
}
