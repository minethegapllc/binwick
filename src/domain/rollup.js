// Weight of a line and everything under it, in whatever unit the parts use.
// Parts without a weight count as zero. An assembly can have its own weight
// (a weldment, for example) on top of its contents.
export function extWeight(node) {
  const inside = (node.children || []).reduce((sum, c) => sum + extWeight(c), 0);
  return (node.qty || 1) * ((node.extra?.unit_weight || 0) + inside);
}
