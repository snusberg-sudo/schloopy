/**
 * Writes e2e/fixtures/perf-200.schloopy.json: 200 nodes cycling through the 33
 * package icons on a free grid (one node every 3 tiles, so 2×2 footprints never
 * touch), 20 of them with `play` on, spread evenly. Re-reads the file and checks
 * it with loadDiagram; exits non-zero if it is not valid.
 *
 * Run: npx tsx scripts/make-perf-fixture.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { addNode, updateItem, type CommandCtx } from "../src/core/commands";
import { createDiagram } from "../src/core/model";
import { loadDiagram } from "../src/core/schema";
import { PACKAGE_ICONS } from "../src/icons/packageManifest";

const NODE_COUNT = 200;
const PLAY_EVERY = 10; // 20 of 200
const COLUMNS = 15;
const SPACING = 3;

const OUT = fileURLToPath(new URL("../e2e/fixtures/perf-200.schloopy.json", import.meta.url));

const footprints = new Map(PACKAGE_ICONS.map((icon) => [icon.id, icon.footprint]));
const ctx: CommandCtx = {
  footprintOf: (iconId) => footprints.get(iconId) ?? { w: 2, h: 2 },
};

function fail(message: string): never {
  console.error(`make-perf-fixture: ${message}`);
  process.exit(1);
}

let diagram = { ...createDiagram("Perf 200"), id: "perf-200" };
for (let i = 0; i < NODE_COUNT; i++) {
  const icon = PACKAGE_ICONS[i % PACKAGE_ICONS.length];
  const tile = { x: (i % COLUMNS) * SPACING, y: Math.floor(i / COLUMNS) * SPACING };
  const added = addNode(diagram, ctx, { iconId: icon.id, tile, label: `${icon.name} ${i + 1}` });
  if (!added) fail(`node ${i} at (${tile.x}, ${tile.y}) was refused`);
  diagram = added.diagram;
  if (i % PLAY_EVERY === 0) diagram = updateItem(diagram, added.id, { play: true });
}

writeFileSync(OUT, `${JSON.stringify(diagram, null, 2)}\n`);

const result = loadDiagram(JSON.parse(readFileSync(OUT, "utf8")));
if (!result.ok) fail(`written file is not a valid diagram: ${result.error}`);
const { nodes } = result.diagram;
const playing = nodes.filter((n) => n.play).length;
if (nodes.length !== NODE_COUNT) fail(`expected ${NODE_COUNT} nodes, found ${nodes.length}`);
if (playing !== NODE_COUNT / PLAY_EVERY) fail(`expected ${NODE_COUNT / PLAY_EVERY} playing, found ${playing}`);
const unknown = nodes.find((n) => !footprints.has(n.iconId));
if (unknown) fail(`unknown icon ${unknown.iconId}`);

console.log(`Wrote ${OUT}: ${nodes.length} nodes, ${playing} playing, ${result.warnings.length} warnings.`);
