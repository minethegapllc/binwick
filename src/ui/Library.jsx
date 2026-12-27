// Right column: the parts library, by category, with search.
import { useState } from "react";
import { money } from "../domain/bomTree.js";
import { Icon } from "./icons.jsx";

function LibItem({ item, categoryId, dnd, onMenu }) {
  const isAsm = item.type === "assembly";
  return (
    <div
      className={"litem" + (isAsm ? " asm" : "")}
      draggable
      tabIndex={0}
      onContextMenu={(e) => onMenu(e, item, categoryId)}
      onDragStart={(e) => dnd.onLibDragStart(e, item)}
      onDragEnd={dnd.onDragEnd}
      title="Drag into the BOM or a sub-assembly"
    >
      <span className="li-ic">{isAsm ? <Icon.assembly /> : <Icon.cube />}</span>
      <div className="li-main">
        <div className="li-pn">{item.pn} <span className="revtag">Rev {item.rev}</span></div>
        <div className="li-desc">{item.desc}</div>
      </div>
      <span className="li-cost">{isAsm ? `${item.children.length} parts` : money(item.cost)}</span>
      <span className="grip"><Icon.grip /></span>
    </div>
  );
}

export function Library({ library, dnd, onMenu }) {
  const [query, setQuery] = useState("");
  const [openIds, setOpenIds] = useState(() => new Set(library.slice(0, 3).map((c) => c.id)));
  const q = query.trim().toLowerCase();
  const matches = (it) => [it.pn, it.desc, it.vendor, it.material].join(" ").toLowerCase().includes(q);
  const toggle = (id) => setOpenIds((ids) => {
    const next = new Set(ids);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <>
      <div className="lib-search">
        <div className="wrap">
          <Icon.search />
          <input
            placeholder="Search parts, vendors, materials…"
            aria-label="Search the library"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="panel-scroll" style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
        {library.map((cat) => {
          const items = q ? cat.items.filter(matches) : cat.items;
          if (q && !items.length) return null;
          const open = q !== "" || openIds.has(cat.id);
          return (
            <div key={cat.id} className={"libcat" + (open ? " open" : "")}>
              <div className="cat-head" onClick={() => !q && toggle(cat.id)}>
                <span className="tw"><Icon.chevron /></span>
                <span className="cn">{cat.name}</span>
                <span className="cnt">{items.length}</span>
              </div>
              {open && items.map((it) => (
                <LibItem key={it.pn} item={it} categoryId={cat.id} dnd={dnd} onMenu={onMenu} />
              ))}
            </div>
          );
        })}
        <div className="lib-hint">
          Drag any item onto a sub-assembly or the top-level BOM. Identical part numbers stack quantity automatically.
        </div>
      </div>
    </>
  );
}
