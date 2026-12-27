// Trees <-> definitions. The canvas works on a tree where a sub-assembly used
// twice appears twice. Storage and files keep each item once, with its contents,
// and rebuild the tree from that.
import { uid } from "./bomTree.js";
import { dedupKey, normalizePartNumber } from "./dedup.js";
import { collectDefs } from "./revisions.js";

export function toDefinition(node) {
  const isAsm = node.type === "assembly";
  return {
    kind: node.type,
    pn: normalizePartNumber(node.pn),
    desc: node.desc || "",
    rev: node.rev || "A",
    material: node.material || "",
    vendor: node.vendor || "",
    cost: isAsm ? 0 : node.cost || 0,
    extra: node.extra || null,
    lines: isAsm ? node.children.map((c) => ({ key: dedupKey(c.pn), qty: c.qty || 1, notes: c.notes || "" })) : [],
  };
}

// Map of key -> definition for everything in these trees.
export function definitionsOf(roots) {
  return new Map([...collectDefs(roots)].map(([key, node]) => [key, toDefinition(node)]));
}

// Rebuild a node and everything under it. lookup(key) returns a definition.
export function buildNode(key, lookup, line = {}, path = []) {
  const def = lookup(key);
  if (!def) throw new Error(`${key} is used but not defined`);
  if (path.includes(key)) throw new Error(`${def.pn} contains itself`);
  const isAsm = def.kind === "assembly";
  const node = {
    id: uid(isAsm ? "a" : "p"), type: def.kind, pn: def.pn, desc: def.desc, rev: def.rev,
    qty: line.qty || 1, material: def.material, vendor: def.vendor, cost: def.cost, notes: line.notes || "",
  };
  if (def.extra) node.extra = def.extra;
  if (isAsm) {
    node.collapsed = false;
    node.children = def.lines.map((l) => buildNode(l.key, lookup, l, [...path, key]));
  }
  return node;
}
