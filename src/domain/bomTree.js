// Pure helpers for the BOM tree the canvas works on. No database, no UI.
//
// A node is one line: { id, type: "part" | "assembly", pn, desc, rev, qty,
// material, vendor, cost, notes, children?, collapsed? }. qty and notes belong
// to the line; everything else belongs to the item. Items may also carry
// `extra` (weight, finish and other attributes the canvas doesn't edit yet).
import { samePartNumber as same } from "./dedup.js";

export const MAX_DEPTH = 5; // deepest allowed level (the top assembly is level 0)

let counter = 0;
export function uid(prefix) {
  counter += 1;
  return `${prefix}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// Deep-copy a node with new ids: library items become BOM lines this way.
export function freshClone(node) {
  const copy = {
    id: uid(node.type === "assembly" ? "a" : "p"),
    type: node.type,
    pn: node.pn,
    desc: node.desc,
    rev: node.rev || "A",
    qty: node.qty || 1,
    material: node.material || "",
    vendor: node.vendor || "",
    cost: node.cost || 0,
    notes: node.notes || "",
  };
  if (node.extra) copy.extra = node.extra;
  if (node.type === "assembly") {
    copy.collapsed = false;
    copy.children = (node.children || []).map(freshClone);
  }
  return copy;
}

// ---- cost and counts ----
export function unitCost(node) {
  if (node.type === "part") return node.cost || 0;
  return (node.children || []).reduce((sum, c) => sum + extCost(c), 0);
}
export function extCost(node) {
  return (node.qty || 1) * unitCost(node);
}
export function partCount(node) {
  if (node.type === "part") return 1;
  return (node.children || []).reduce((sum, c) => sum + partCount(c), 0);
}
export function heightOf(node) {
  if (node.type !== "assembly" || !node.children?.length) return 0;
  return 1 + Math.max(...node.children.map(heightOf));
}
export function money(n) {
  return "$" + (n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---- walking ----
export function eachNode(node, fn) {
  fn(node);
  (node.children || []).forEach((c) => eachNode(c, fn));
}
export function mapAll(node, fn) {
  const n = fn(node);
  return n.children ? { ...n, children: n.children.map((c) => mapAll(c, fn)) } : n;
}
// How many lines in the tree carry this part number.
export function useCount(tree, pn) {
  let count = 0;
  eachNode(tree, (n) => { if (same(n.pn, pn)) count += 1; });
  return count;
}
export function findPn(tree, pn) {
  let hit = null;
  eachNode(tree, (n) => { if (!hit && same(n.pn, pn)) hit = n; });
  return hit;
}
// { node, parent, index } for an id, or null.
export function find(tree, id) {
  let result = null;
  (function walk(node, parent, index) {
    if (node.id === id) { result = { node, parent, index }; return true; }
    return (node.children || []).some((c, i) => walk(c, node, i));
  })(tree, null, -1);
  return result;
}
export function depthOf(tree, id) {
  let depth = -1;
  (function walk(node, d) {
    if (node.id === id) { depth = d; return true; }
    return (node.children || []).some((c) => walk(c, d + 1));
  })(tree, 0);
  return depth;
}
export function isAncestor(tree, ancestorId, id) {
  const f = find(tree, ancestorId);
  return !!f && find(f.node, id) !== null;
}

// ---- immutable edits ----
export function updateNode(tree, id, fn) {
  if (tree.id === id) return fn(tree);
  if (!tree.children) return tree;
  return { ...tree, children: tree.children.map((c) => updateNode(c, id, fn)) };
}
export function removeNode(tree, id) {
  let removed = null;
  const walk = (node) => {
    if (!node.children) return node;
    const children = [];
    for (const c of node.children) {
      if (c.id === id) removed = c;
      else children.push(walk(c));
    }
    return { ...node, children };
  };
  return { tree: walk(tree), removed };
}

// Two lines for the same item in one assembly become one: quantities add, and
// differing notes are both kept.
function combineLines(a, b) {
  const notes = [...new Set([a.notes, b.notes].filter(Boolean))].join("; ");
  return { ...a, qty: (a.qty || 1) + (b.qty || 1), notes };
}

// Add `node` to a list of lines, combining with an existing line for the same
// item. Lines in different assemblies never combine.
function addLine(lines, node, index) {
  const at = lines.findIndex((c) => c.type === node.type && same(c.pn, node.pn));
  if (at >= 0) return lines.map((c, i) => (i === at ? combineLines(c, node) : c));
  const next = [...lines];
  next.splice(index ?? next.length, 0, node);
  return next;
}
export function insertInto(tree, parentId, node, index) {
  return updateNode(tree, parentId, (parent) => (
    parent.type === "assembly"
      ? { ...parent, collapsed: false, children: addLine(parent.children, node, index) }
      : parent
  ));
}
// Empty one assembly's lines into another and remove it. Three of an assembly
// bring three times its contents.
export function mergeAssemblies(tree, srcId, dstId) {
  const src = find(tree, srcId);
  if (!src) return tree;
  return updateNode(removeNode(tree, srcId).tree, dstId, (dst) => ({
    ...dst,
    collapsed: false,
    children: src.node.children
      .map((c) => ({ ...freshClone(c), qty: c.qty * src.node.qty }))
      .reduce((lines, c) => addLine(lines, c), dst.children),
  }));
}
export function setCollapsedAll(tree, collapsed) {
  const root = mapAll(tree, (n) => (n.type === "assembly" ? { ...n, collapsed } : n));
  return { ...root, collapsed: false };
}

// Rows for print and CSV: { node, level, unit, ext }.
export function flatten(tree, maxLevel = Infinity) {
  const rows = [];
  (function walk(node, level) {
    rows.push({ node, level, unit: unitCost(node), ext: extCost(node) });
    if (level < maxLevel) (node.children || []).forEach((c) => walk(c, level + 1));
  })(tree, 0);
  return rows;
}

// Unit cost as text: two decimals, or up to six for sub-cent hardware.
export function costText(n) {
  return (n || 0).toFixed(6).replace(/0{1,4}$/, "");
}
