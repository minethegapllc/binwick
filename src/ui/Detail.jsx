// Center column: the selected item, and its contents as cards.
import { costText, extCost, money, partCount, unitCost, useCount } from "../domain/bomTree.js";
import { normalizePartNumber } from "../domain/dedup.js";
import { master, status } from "../domain/revisions.js";
import { QtyInput } from "./QtyInput.jsx";
import { Icon } from "./icons.jsx";

// Text you can click and type over. onCommit returns true if the value was taken;
// otherwise the old text comes back.
function EditableText({ value, label, className, onCommit }) {
  return (
    <div
      key={value}
      className={className}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={label}
      onBlur={(e) => {
        const text = normalizePartNumber(e.currentTarget.innerText);
        if (text === value || !onCommit(text)) e.currentTarget.textContent = value;
      }}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
    >{value}</div>
  );
}

function Field({ label, value, mono, full, onCommit }) {
  const cls = "fv" + (mono ? " mono" : "");
  return (
    <div className={"field" + (full ? " full" : "")}>
      <div className="fl">{label}</div>
      {onCommit
        ? <EditableText value={value} label={label} className={cls} onCommit={onCommit} />
        : <div className={cls}>{value}</div>}
    </div>
  );
}

function QtyBox({ value, pn, onChange, onInvalid }) {
  return (
    <div className="qtybox" onClick={(e) => e.stopPropagation()}>
      <button aria-label={`One less ${pn}`} onClick={() => onChange(Math.max(1, value - 1))}>−</button>
      <QtyInput value={value} label={`Quantity of ${pn}`} onChange={onChange} onInvalid={onInvalid} />
      <button aria-label={`One more ${pn}`} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

function ChildCard({ node, onSelect, onQty, onDelete, onInvalid, dnd }) {
  const isAsm = node.type === "assembly";
  const meta = isAsm
    ? `${partCount(node)} parts · ${money(unitCost(node))}/ea`
    : [node.material, node.vendor].filter(Boolean).join(" · ") || "—";
  return (
    <div
      className={"pcard" + (isAsm ? " asm" : "") + (dnd.draggingId === node.id ? " dragging" : "")}
      draggable
      onContextMenu={(e) => dnd.onMenu(e, node)}
      onDragStart={(e) => dnd.onRowDragStart(e, node.id)}
      onDragEnd={dnd.onDragEnd}
      onClick={() => isAsm && onSelect(node.id)}
      style={{ cursor: isAsm ? "pointer" : "grab" }}
      title={isAsm ? "Click to open · drag to move" : "Drag to move"}
    >
      <span className="pc-ic">{isAsm ? <Icon.assembly className="ic-asm" /> : <Icon.part className="ic-part" />}</span>
      <div className="pc-main">
        <div className="pc-pn">{node.pn} <span className="revtag">Rev {node.rev}</span></div>
        <div className="pc-desc">{node.desc}</div>
        <div className="pc-meta">{meta}</div>
      </div>
      <div className="pc-right">
        <QtyBox value={node.qty} pn={node.pn} onChange={(v) => onQty(node.id, v)} onInvalid={onInvalid} />
        <span className="pc-cost">{money(extCost(node))}</span>
        <button className="icon-btn pc-x" title="Remove" onClick={(e) => { e.stopPropagation(); onDelete(node.id); }}>
          <Icon.x />
        </button>
      </div>
    </div>
  );
}

export function Detail({ tree, library, node, onSelect, onField, onQty, onDelete, onSaveToLib, onInvalid, dnd, dropActive }) {
  if (!node) {
    return (
      <div className="empty-center">
        <Icon.layers />
        <div style={{ fontWeight: 600, color: "var(--ink-2)" }}>No item selected</div>
        <div>Select a line in the BOM to inspect and edit it here.</div>
      </div>
    );
  }
  const isAsm = node.type === "assembly";
  const isRoot = node.id === tree.id;
  const st = status(library, node);
  const uses = useCount(tree, node.pn);
  const set = (key) => (value) => onField(node.id, key, value);

  return (
    // Keyed by line so a half-typed edit never lands on the next selection.
    <div className="center-body" key={node.id}>
      <div className="detail">
        <div className="d-top">
          <div className={"d-badge" + (isAsm ? "" : " part")}>{isAsm ? <Icon.assembly /> : <Icon.part />}</div>
          <div className="d-head">
            <EditableText className="d-pn" label="Part number" value={node.pn} onCommit={set("pn")} />
            <EditableText className="d-desc" label="Description" value={node.desc} onCommit={set("desc")} />
          </div>
          <div className="d-kpis">
            {!isRoot && <div className="kpi"><div className="k">Qty</div><div className="v">{node.qty}</div></div>}
            <div className="kpi">
              <div className="k">Rev</div>
              <EditableText className="v" label="Rev" value={node.rev} onCommit={set("rev")} />
            </div>
            <div className="kpi"><div className="k">Unit</div><div className="v">{money(unitCost(node))}</div></div>
            <div className="kpi"><div className="k">Ext</div><div className="v" style={{ color: "var(--accent)" }}>{money(extCost(node))}</div></div>
          </div>
        </div>
        {uses > 1 && (
          <div className="shared">
            {isAsm
              ? `Used in ${uses} places. Adding, removing or changing its contents updates all of them.`
              : `Used on ${uses} lines. Edits here update all of them in this BOM; quantity and notes stay per line.`}
          </div>
        )}
        {!isRoot && (
          <div className={"libbar " + st}>
            <span>
              {st === "new" && "Not in the library"}
              {st === "saved" && `Matches library rev ${node.rev}`}
              {st === "changed" && `Changed since library rev ${master(library, node.pn).rev}`}
            </span>
            <button className="btn" disabled={st === "saved"} onClick={() => onSaveToLib(node.id)}>
              <Icon.save /> Save to Library
            </button>
          </div>
        )}
        <div className="fields">
          {isAsm ? (
            <>
              <Field label="Type" value="Sub-assembly" />
              <Field label="Components" value={`${partCount(node)} parts`} />
            </>
          ) : (
            <>
              <Field label="Material / Finish" value={node.material} onCommit={set("material")} />
              <Field label="Vendor / Mfr" value={node.vendor} onCommit={set("vendor")} />
              <Field label="Unit Cost ($)" mono value={costText(node.cost)} onCommit={set("cost")} />
              <Field label="Extended" mono value={money(extCost(node))} />
            </>
          )}
          <Field label="Notes" full value={node.notes} onCommit={set("notes")} />
        </div>
      </div>

      {isAsm && (
        <>
          <div className="children-head">
            <span className="ct">{isRoot ? "Top-Level Lines" : "Components"}</span>
            <span className="cc">{node.children.length} item{node.children.length === 1 ? "" : "s"}</span>
          </div>
          <div className="cards">
            {node.children.map((c) => (
              <ChildCard key={c.id} node={c} onSelect={onSelect} onQty={onQty} onDelete={onDelete} onInvalid={onInvalid} dnd={dnd} />
            ))}
          </div>
          <div
            className={"dropzone" + (dropActive ? " active" : "")}
            onDragOver={(e) => dnd.onZoneDragOver(e, node.id)}
            onDragLeave={dnd.onZoneDragLeave}
            onDrop={(e) => dnd.onZoneDrop(e, node.id)}
          >
            Drag parts or sub-assemblies here to add to <strong>{node.pn}</strong>
          </div>
        </>
      )}
    </div>
  );
}
