// BOM <-> JSON file. Each item appears once with its contents, however many
// places use it, so the file carries everything needed to rebuild the BOM.
import { MAX_DEPTH, heightOf } from "../domain/bomTree.js";
import { buildNode, definitionsOf } from "../domain/definitions.js";
import { dedupKey, normalizePartNumber } from "../domain/dedup.js";

const FORMAT = "binwick/bom";
const OLD_FORMATS = ["benchtree/bom", "bom-forge/bom"]; // the app's earlier names; those files still open
const FORMAT_VERSION = 1;

// Every item in these trees, once each.
export function itemsToJson(roots) {
  const defs = definitionsOf(roots);
  return [...defs.values()].map(({ kind, pn, desc, rev, material, vendor, cost, extra, lines }) => ({
    part_number: pn, kind, description: desc, rev, material, vendor, unit_cost: cost, ...(extra && { extra }),
    ...(kind === "assembly" && { lines: lines.map((l) => ({ part_number: defs.get(l.key).pn, qty: l.qty, notes: l.notes })) }),
  }));
}

export function bomToJson(tree) {
  return {
    format: FORMAT,
    format_version: FORMAT_VERSION,
    exported_at: new Date().toISOString(),
    root: normalizePartNumber(tree.pn),
    notes: tree.notes || "",
    items: itemsToJson([tree]),
  };
}

// Files can be edited by hand, so only values the database accepts get through.
const text = (v) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const number = (v) => (Number.isFinite(v) && v >= 0 ? v : null);

function readExtra(x) {
  const extra = {};
  if (text(x?.uom)) extra.uom = text(x.uom);
  if (number(x?.unit_weight) !== null) extra.unit_weight = x.unit_weight;
  if (text(x?.profile)) extra.profile = text(x.profile);
  if (number(x?.thickness) !== null) extra.thickness = x.thickness;
  if (text(x?.finish)) extra.finish = text(x.finish);
  if (x?.custom && typeof x.custom === "object") extra.custom = x.custom;
  return Object.keys(extra).length ? extra : null;
}

// Item list -> Map of key -> definition. Throws a readable error for bad items.
export function itemsFromJson(items) {
  const defs = new Map();
  for (const it of items) {
    const pn = normalizePartNumber(text(it.part_number)), key = dedupKey(pn);
    if (!key) throw new Error("An item has no part number.");
    if (defs.has(key)) throw new Error(`${pn} is defined twice.`);
    if (it.kind !== "part" && it.kind !== "assembly") throw new Error(`${pn} must be a part or an assembly.`);
    const lines = ((it.kind === "assembly" && it.lines) || []).map((l) => ({
      key: dedupKey(text(l.part_number)), qty: l.qty, notes: text(l.notes),
    }));
    const seen = new Set();
    for (const l of lines) {
      if (!(Number.isFinite(l.qty) && l.qty > 0)) throw new Error(`${l.key} in ${pn} needs a quantity above zero.`);
      if (seen.has(l.key)) throw new Error(`${l.key} is listed twice in ${pn}.`);
      seen.add(l.key);
    }
    defs.set(key, {
      kind: it.kind, pn, desc: text(it.description), rev: text(it.rev) || "A", material: text(it.material),
      vendor: text(it.vendor), cost: number(it.unit_cost) ?? 0, extra: readExtra(it.extra), lines,
    });
  }
  return defs;
}

// Returns a BOM tree. Throws a readable error if the file can't be used.
export function bomFromJson(file) {
  if (![FORMAT, ...OLD_FORMATS].includes(file?.format)) throw new Error("This isn't a Binwick file.");
  if (file.format_version > FORMAT_VERSION) throw new Error("This file was made by a newer version of Binwick.");
  const defs = itemsFromJson(file.items);
  const tree = buildNode(dedupKey(text(file.root)), (k) => defs.get(k), { notes: text(file.notes) });
  if (tree.type !== "assembly") throw new Error("The top item must be an assembly.");
  if (heightOf(tree) > MAX_DEPTH) throw new Error(`This BOM goes deeper than level ${MAX_DEPTH}.`);
  return tree;
}
