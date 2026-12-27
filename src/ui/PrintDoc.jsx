// The printed BOM: a plain table, indented by level. Only visible when printing.
import { extCost, flatten, money } from "../domain/bomTree.js";

export function PrintDoc({ tree, scope }) {
  const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  return (
    <div className="print-doc">
      <div className="pd-head">
        <div>
          <div className="pd-title">{tree.pn} — {tree.desc}</div>
          <div className="pd-meta">
            Indented Bill of Materials · {scope === "top" ? "Top Level Only" : "Fully Expanded"} · {date}
          </div>
        </div>
        <div className="pd-total">
          <div className="pd-total-k">Rolled-Up Cost</div>
          <div className="pd-total-v">{money(extCost(tree))}</div>
        </div>
      </div>
      <table className="pd-table">
        <thead>
          <tr>
            <th className="c-lvl">Lvl</th>
            <th className="c-pn">Part Number</th>
            <th className="c-qty">Rev</th>
            <th className="c-desc">Description</th>
            <th className="c-qty">Qty</th>
            <th className="c-mat">Material / Finish</th>
            <th className="c-ven">Vendor / Mfr</th>
            <th className="c-num">Unit</th>
            <th className="c-num">Ext</th>
          </tr>
        </thead>
        <tbody>
          {flatten(tree, scope === "top" ? 1 : Infinity).map(({ node: n, level, unit, ext }) => {
            const blank = n.type === "assembly" ? "—" : "";
            return (
              <tr key={n.id} className={n.type === "assembly" ? "r-asm" : "r-part"}>
                <td className="c-lvl">{level}</td>
                <td className="c-pn" style={{ paddingLeft: 6 + level * 16 }}>{n.pn}</td>
                <td className="c-qty">{n.rev}</td>
                <td className="c-desc">{n.desc}</td>
                <td className="c-qty">{n.qty}</td>
                <td className="c-mat">{n.material || blank}</td>
                <td className="c-ven">{n.vendor || blank}</td>
                <td className="c-num">{unit ? money(unit) : "—"}</td>
                <td className="c-num">{money(ext)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
