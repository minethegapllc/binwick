// Where a dragged or keyed line lands: gaps, levels, indent, outdent.
import {
  MAX_DEPTH, depthOf, eachNode, find, heightOf, insertInto, removeNode, updateNode,
} from "./bomTree.js";
import { samePartNumber as same } from "./dedup.js";

// Rows on screen, top to bottom, leaving out the line being dragged.
export function visibleRows(tree, skipId) {
  const rows = [];
  (function walk(node, level, parent) {
    if (node.id === skipId) return;
    rows.push({ node, level, parent });
    if (node.type === "assembly" && !node.collapsed) node.children.forEach((c) => walk(c, level + 1, node));
  })(tree, 0, null);
  return rows;
}

// Levels a line of this height may take in the gap below row i.
export function gapRange(rows, i, height) {
  const prev = rows[i], next = rows[i + 1];
  const canGoInside = prev.node.type === "assembly" && (!prev.node.collapsed || !prev.node.children.length);
  return {
    min: next ? Math.max(1, next.level) : 1,
    max: Math.min(canGoInside ? prev.level + 1 : prev.level, MAX_DEPTH - height),
  };
}

// Turn "the gap below row i, at about this level" into a parent and position.
export function resolveGap(rows, i, wanted, height) {
  const { min, max } = gapRange(rows, i, height);
  if (max < min) return null;
  const level = Math.min(max, Math.max(min, wanted));
  let parent = null, after = null;
  for (let k = i; k >= 0; k--) {
    if (rows[k].level === level && !after) after = rows[k].node;
    if (rows[k].level === level - 1) { parent = rows[k].node; break; }
  }
  return {
    kind: "gap", rowId: rows[i].node.id, level, min, max,
    parentId: parent.id, parentPn: parent.pn, afterId: after ? after.id : null,
  };
}

// Put a line in an assembly right after `afterId` (first when null).
export function place(tree, node, parentId, afterId) {
  const parent = find(tree, parentId).node;
  const index = afterId ? parent.children.findIndex((c) => c.id === afterId) + 1 : 0;
  return insertInto(tree, parentId, node, index);
}
export function move(tree, id, parentId, afterId) {
  const { tree: without, removed } = removeNode(tree, id);
  return place(without, removed, parentId, afterId);
}

// Why `node` can't go into `parent`, or null. `from` is its current parent.
export function blocked(node, parent, from) {
  if (from && from.id !== parent.id && same(from.pn, parent.pn)) {
    return `Both are ${parent.pn}, so their contents already match`;
  }
  let inside = false;
  eachNode(node, (n) => { if (n.type === "assembly" && same(n.pn, parent.pn)) inside = true; });
  return inside ? `${parent.pn} can't contain itself` : null;
}

// ---- keyboard moves: each returns { tree }, { error } or {} ----
export function indent(tree, id) {
  const f = find(tree, id);
  if (!f || !f.parent) return { error: "The top level can't be indented" };
  const above = f.parent.children[f.index - 1];
  if (!above) return { error: "Nothing above to indent under" };
  if (above.type !== "assembly") {
    return { error: `${above.pn} is a part. Right-click it and choose Create sub-assy first` };
  }
  const no = blocked(f.node, above, f.parent);
  if (no) return { error: no };
  if (depthOf(tree, id) + 1 + heightOf(f.node) > MAX_DEPTH) return { error: `Can't go deeper than level ${MAX_DEPTH}` };
  return { tree: move(tree, id, above.id, above.children.at(-1)?.id ?? null) };
}
export function outdent(tree, id) {
  const f = find(tree, id);
  if (!f || !f.parent) return { error: "The top level can't be outdented" };
  const grandparent = find(tree, f.parent.id).parent;
  if (!grandparent) return { error: "Already at the first level" };
  return { tree: move(tree, id, grandparent.id, f.parent.id) };
}
export function shift(tree, id, dir) {
  const f = find(tree, id);
  if (!f || !f.parent) return {};
  const to = f.index + dir;
  if (to < 0 || to >= f.parent.children.length) return { error: "Already at the end of this assembly" };
  const children = [...f.parent.children];
  children.splice(to, 0, children.splice(f.index, 1)[0]);
  return { tree: updateNode(tree, f.parent.id, (n) => ({ ...n, children })) };
}

// Put a part inside a new sub-assembly that takes over its line. The new line
// carries the quantity (4 feet -> 4 sub-assys of 1 foot), so totals don't change.
export function wrap(tree, id, assembly) {
  const f = find(tree, id);
  if (!f || f.node.type !== "part") return {};
  if (depthOf(tree, id) + 1 > MAX_DEPTH) return { error: `Can't go deeper than level ${MAX_DEPTH}` };
  return { tree: updateNode(tree, id, (n) => ({ ...assembly, qty: n.qty, children: [{ ...n, qty: 1 }] })) };
}
