// Left column: the indented BOM.
import { extCost, money } from "../domain/bomTree.js";
import { status } from "../domain/revisions.js";
import { Icon } from "./icons.jsx";

export const INDENT = 17; // px per level

const STATUS_HINT = {
  saved: "Matches the library",
  changed: "Changed since the library version",
  new: "Not in the library",
};

function TreeRow({ node, level, ...shared }) {
  const { library, selectedId, onSelect, onToggle, onRequestDelete, dnd } = shared;
  const isRoot = level === 0;
  const isAsm = node.type === "assembly";
  const open = isAsm && !node.collapsed;
  const st = isRoot ? null : status(library, node);

  const dt = dnd.dropTarget;
  const gap = dt?.kind === "gap" && dt.rowId === node.id ? dt : null;
  const cls = ["trow"];
  if (isAsm) cls.push("asm");
  if (node.id === selectedId) cls.push("sel");
  if (open) cls.push("open");
  if (dt?.kind === "into" && dt.id === node.id) cls.push("drop-into");
  if (dt?.kind === "gap" && dt.parentId === node.id) cls.push("drop-parent");
  if (dnd.draggingId === node.id) cls.push("dragging");

  return (
    <>
      <div
        className={cls.join(" ")}
        style={{ paddingLeft: 8 + level * INDENT }}
        draggable={!isRoot}
        onClick={() => onSelect(node.id)}
        onContextMenu={(e) => dnd.onMenu(e, node)}
        onDragStart={(e) => dnd.onRowDragStart(e, node.id)}
        onDragEnd={dnd.onDragEnd}
        onDragOver={(e) => dnd.onRowDragOver(e, node)}
        onDrop={dnd.onRowDrop}
      >
        {Array.from({ length: level }, (_, i) => (
          <span key={i} className="guide" style={{ left: 8 + i * INDENT + 9 }} />
        ))}
        {gap && (
          <span className="drop-line" style={{ bottom: -1, left: 8 + gap.level * INDENT + 20 }}>
            <span className="drop-tag">Level {gap.level} · {gap.parentPn}</span>
          </span>
        )}
        <span
          className={"twist" + (isAsm ? "" : " leaf")}
          onClick={(e) => { e.stopPropagation(); if (isAsm) onToggle(node.id); }}
        >
          {isAsm && <Icon.chevron />}
        </span>
        <span className={"nodeicon " + (isAsm ? "ic-asm" : "ic-part")}>
          {isAsm ? <Icon.assembly /> : <Icon.part />}
        </span>
        <span className="pn" title={node.pn}>{node.pn}</span>
        <span className="desc" title={node.desc}>{node.desc}</span>
        <span className="rev" title={STATUS_HINT[st]}>{node.rev}{st === "changed" ? "*" : ""}</span>
        <span className="qty">×{node.qty}</span>
        <span className="cost">{money(extCost(node))}</span>
        {isRoot ? <span className="rowdel" /> : (
          <button
            className="rowdel"
            title={isAsm ? "Delete sub-assembly" : "Delete part"}
            onClick={(e) => { e.stopPropagation(); onRequestDelete(node.id); }}
          >
            <Icon.x />
          </button>
        )}
      </div>
      {open && node.children.map((c) => <TreeRow key={c.id} node={c} level={level + 1} {...shared} />)}
    </>
  );
}

export function BomTree({ tree, ...shared }) {
  return <div className="tree"><TreeRow node={tree} level={0} {...shared} /></div>;
}
