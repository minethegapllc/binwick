// Indented BOM as CSV text.
import { costText, flatten } from "../domain/bomTree.js";

const HEADER = ["Level", "Part Number", "Rev", "Description", "Qty", "Material/Finish", "Vendor/Mfr", "Unit Cost", "Ext Cost", "Notes"];

const cell = (v) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function bomToCsv(tree) {
  const rows = flatten(tree).map(({ node: n, level, unit, ext }) => [
    level, "  ".repeat(level) + n.pn, n.rev, n.desc, n.qty, n.material, n.vendor, costText(unit), ext.toFixed(2), n.notes,
  ]);
  return [HEADER, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}
