// Every pop-up: library editor, save warning, combine, delete, print, settings.
import { useEffect, useRef, useState } from "react";
import { costText, eachNode, findPn, freshClone, partCount, useCount } from "../domain/bomTree.js";
import { normalizePartNumber, samePartNumber as same } from "../domain/dedup.js";
import { defSig, libraryItems, libraryUsers, master, nextRev, savePlan, status } from "../domain/revisions.js";
import { QtyInput } from "./QtyInput.jsx";
import { Icon } from "./icons.jsx";

const places = (n) => `${n} place${n === 1 ? "" : "s"}`;

// Shown under a change to an item that other library assemblies contain.
function AlsoIn({ library, pns }) {
  const users = libraryUsers(library, pns);
  if (!users.length) return null;
  return <div className="none">Also changes what's inside {users.join(", ")} in the library. Their revs stay the same.</div>;
}

const FOCUSABLE = "button:not(:disabled), input, select, [tabindex='0']";

// Keyboard focus stays inside while open, so keys can't edit the BOM behind it.
// Escape closes. Clicking outside closes too, unless there is typing to lose.
function Modal({ onClose, wide, keepOnOutsideClick, children }) {
  const box = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    if (!box.current.contains(before)) box.current.querySelector(FOCUSABLE).focus();
    return () => { if (before?.isConnected) before.focus(); };
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab") return;
      const all = [...box.current.querySelectorAll(FOCUSABLE)];
      const at = all.indexOf(document.activeElement);
      const leaving = e.shiftKey ? at <= 0 : at < 0 || at === all.length - 1;
      if (leaving) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0).focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget && !keepOnOutsideClick) onClose(); }}>
      <div ref={box} className={"modal" + (wide ? " wide" : "")} role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

function Option({ icon: OptionIcon, title, onClick, children }) {
  return (
    <div className="m-opt" role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => { if (e.key === "Enter") onClick(); }}>
      <div className="mo-ic"><OptionIcon /></div>
      <div>
        <div className="mo-t">{title}</div>
        <div className="mo-d">{children}</div>
      </div>
    </div>
  );
}

// ---- library: edit an item, or copy it into a new one ----
// onSave returns an error message, or nothing when it worked.
export function EditItem({ mode, item, pn, doc, onSave, onClose }) {
  const isAsm = item.type === "assembly";
  const copy = mode === "copy";
  const [f, setF] = useState({
    pn: pn || item.pn, rev: copy ? "A" : nextRev(item.rev), desc: item.desc, material: item.material,
    vendor: item.vendor, cost: costText(item.cost), notes: item.notes,
  });
  const [lines, setLines] = useState(item.children || []);
  const [adding, setAdding] = useState("");
  const [err, setErr] = useState("");
  const first = useRef(null);
  useEffect(() => { first.current.focus(); if (copy) first.current.select(); }, [copy]);

  const uses = useCount(doc.tree, item.pn);
  const inBom = findPn(doc.tree, item.pn);
  const conflict = !copy && inBom && status(doc.library, inBom) === "changed";

  const next = {
    ...item, pn: normalizePartNumber(f.pn), rev: f.rev.trim(), desc: f.desc.trim(), notes: f.notes.trim(),
    ...(isAsm ? { children: lines } : { material: f.material.trim(), vendor: f.vendor.trim(), cost: f.cost === costText(item.cost) ? item.cost : Number(f.cost) }),
  };
  const dirty = copy || conflict || defSig({ ...next, rev: item.rev }) !== defSig(item) || next.notes !== item.notes;

  const addLine = () => {
    const m = master(doc.library, adding);
    if (!m) { setErr(adding ? `${adding} isn't in the library` : "Pick a library item to add"); return; }
    let loops = false;
    eachNode(m, (n) => { if (same(n.pn, copy ? next.pn : item.pn)) loops = true; });
    if (loops) { setErr(`${copy ? next.pn : item.pn} can't contain itself`); return; }
    const at = lines.findIndex((l) => same(l.pn, m.pn));
    setLines(at < 0 ? [...lines, freshClone(m)] : lines.map((l, i) => (i === at ? { ...l, qty: l.qty + 1 } : l)));
    setAdding(""); setErr("");
  };
  const submit = (e) => {
    e.preventDefault();
    if (!next.pn || !next.rev) { setErr("Part number and rev are required"); return; }
    if (!isAsm && !(f.cost.trim() && next.cost >= 0)) { setErr("Unit cost must be a number"); return; }
    setErr(onSave(next) || "");
  };
  const input = (name, label, cls = "", props = {}) => (
    <label className={"ef " + cls}>
      <span>{label}</span>
      <input name={name} value={f[name]} onChange={(e) => { setF({ ...f, [name]: e.target.value }); setErr(""); }} {...props} />
    </label>
  );

  return (
    <Modal onClose={onClose} wide keepOnOutsideClick>
      <form onSubmit={submit}>
        <div className="m-head">
          <div className="m-title">{copy ? `New ${isAsm ? "sub-assembly" : "part"} from ${item.pn}` : `Edit ${item.pn}`}</div>
          <div className="m-sub">
            {copy
              ? `Adds a new library item. ${item.pn} is not changed.`
              : `Updates the library${uses ? ` and ${places(uses)} in this BOM` : ". Not used in this BOM"}.`}
          </div>
        </div>
        <div className="edit-body">
          {conflict && (
            <div className="warnbar">This BOM has changes to {item.pn} that aren't in the library. Saving here replaces them.</div>
          )}
          <div className="efs">
            {input("pn", "Part number", "", { ref: first })}
            {input("rev", copy ? "Rev" : `Rev (was ${item.rev})`, "sm")}
            {input("desc", "Description", "full")}
            {!isAsm && input("material", "Material / finish")}
            {!isAsm && input("vendor", "Vendor / mfr")}
            {!isAsm && input("cost", "Unit cost ($)", "sm", { inputMode: "decimal" })}
            {input("notes", "Default note for new lines", isAsm ? "full" : "grow")}
          </div>
          {isAsm && (
            <div className="contents">
              <div className="set-label">Contents</div>
              {lines.map((l, i) => (
                <div className="krow" key={l.pn}>
                  <b>{l.pn}</b>
                  <span>{l.desc}</span>
                  <QtyInput
                    value={l.qty} label={`Quantity of ${l.pn}`} onInvalid={setErr}
                    onChange={(qty) => { setLines(lines.map((x, j) => (j === i ? { ...x, qty } : x))); setErr(""); }}
                  />
                  <button type="button" className="icon-btn" title={`Remove ${l.pn}`}
                    onClick={() => setLines(lines.filter((_, j) => j !== i))}><Icon.x /></button>
                </div>
              ))}
              {!lines.length && <div className="none">Empty</div>}
              <div className="set-row">
                <input
                  className="set-input" name="add" list="library-numbers" placeholder="Add a library item by number"
                  value={adding}
                  onChange={(e) => { setAdding(e.target.value); setErr(""); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLine(); } }}
                />
                <datalist id="library-numbers">
                  {libraryItems(doc.library).map((it) => <option key={it.pn} value={it.pn}>{it.desc}</option>)}
                </datalist>
                <button type="button" className="btn" onClick={addLine}><Icon.plus /> Add</button>
              </div>
            </div>
          )}
          {!copy && <AlsoIn library={doc.library} pns={[item.pn]} />}
          {err && <div className="errline" role="alert">{err}</div>}
        </div>
        <div className="m-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!dirty}>{copy ? "Create" : `Save as rev ${f.rev}`}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---- save to library ----
// Suggest where a new item belongs: with other items that share its prefix.
function suggestCategory(library, node) {
  const prefix = node.pn.split("-")[0];
  const alike = library.find((c) => c.items.some((it) => it.type === node.type && it.pn.split("-")[0] === prefix));
  const sameKind = library.find((c) => c.items.some((it) => it.type === node.type));
  return (alike || sameKind || library[0]).id;
}

export function SaveConfirm({ node, doc, onSave, onClose }) {
  const [self, ...inside] = savePlan(doc, node);
  const isNew = !master(doc.library, node.pn);
  const [category, setCategory] = useState(() => suggestCategory(doc.library, node));
  return (
    <Modal onClose={onClose}>
      <div className="m-head">
        <div className="m-title danger-title">
          <span className="warn-ic"><Icon.warn /></span>
          {isNew ? `Add ${node.pn} to the library?` : `Update ${node.pn} in the library?`}
        </div>
        <div className="m-sub">
          {isNew ? `It will be added at rev ${self.to}.` : "This changes the library item and every place it is used in this BOM."}
        </div>
      </div>
      <div className="edit-body">
        {!isNew && (
          <table className="plan">
            <thead><tr><th>Item</th><th>Library rev</th><th>In this BOM</th></tr></thead>
            <tbody>
              {[self, ...inside].map((p) => (
                <tr key={p.pn}><td><b>{p.pn}</b></td><td>{p.from} → {p.to}</td><td>{places(p.uses)} updated</td></tr>
              ))}
            </tbody>
          </table>
        )}
        {!isNew && inside.length > 0 && <div className="none">Items inside {node.pn} that also changed are included.</div>}
        {isNew && inside.length > 0 && (
          <div>
            Changed items inside it are updated too:{" "}
            {inside.map((p) => `${p.pn} (rev ${p.from} → ${p.to}, ${places(p.uses)})`).join(", ")}.
          </div>
        )}
        <AlsoIn library={doc.library} pns={[self, ...inside].map((p) => p.pn)} />
        {isNew && (
          <label className="ef full">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              {doc.library.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="m-foot">
        <button className="btn" autoFocus onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={() => onSave(node, category)}>
          <Icon.save /> {isNew ? "Add to library" : "Update library and BOM"}
        </button>
      </div>
    </Modal>
  );
}

// ---- one sub-assembly dropped onto another ----
export function CombineDialog({ srcPn, dstPn, onMerge, onNest, onClose }) {
  return (
    <Modal onClose={onClose}>
      <div className="m-head">
        <div className="m-title">Combine sub-assemblies</div>
        <div className="m-sub">You dropped <strong>{srcPn}</strong> onto <strong>{dstPn}</strong>. How should they be combined?</div>
      </div>
      <div className="m-opts">
        <Option icon={Icon.merge} title="Merge & combine quantities" onClick={onMerge}>
          Flatten all parts of {srcPn} into {dstPn}. Matching part numbers stack their quantities. {srcPn} is removed.
        </Option>
        <Option icon={Icon.nest} title="Nest as sub-assembly" onClick={onNest}>
          Keep {srcPn} intact and place it as a child sub-assembly inside {dstPn}.
        </Option>
      </div>
      <div className="m-foot"><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

export function DeleteConfirm({ node, onDelete, onClose }) {
  const count = node.type === "assembly" ? partCount(node) : 0;
  return (
    <Modal onClose={onClose}>
      <div className="m-head">
        <div className="m-title danger-title">
          <span className="warn-ic"><Icon.warn /></span>
          Delete {node.type === "assembly" ? "sub-assembly" : "part"}?
        </div>
        <div className="m-sub">
          <strong>{node.pn}</strong> — {node.desc} will be removed from the BOM
          {count > 0 && <>, along with all <strong>{count} part{count === 1 ? "" : "s"}</strong> it contains</>}.
          {" "}Undo (Ctrl+Z) brings it back.
        </div>
      </div>
      <div className="m-foot">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn danger" onClick={onDelete}><Icon.trash /> Delete</button>
      </div>
    </Modal>
  );
}

// ---- opening a backup ----
export function OpenBackup({ current, backup, savedAt, onReplace, onClose }) {
  const row = (label, s) => (
    <tr><td><b>{label}</b></td><td>{s.pn} — {s.desc}</td><td>{s.parts}</td><td>{s.libraryItems}</td></tr>
  );
  const when = Number.isNaN(savedAt.getTime()) ? ""
    : ` The backup was saved ${savedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}.`;
  return (
    <Modal onClose={onClose} wide>
      <div className="m-head">
        <div className="m-title danger-title">
          <span className="warn-ic"><Icon.warn /></span>
          Replace your BOM and library with this backup?
        </div>
        <div className="m-sub">
          Everything open now is replaced.{when} Undo (Ctrl+Z) brings your current work back, but only until you reload or close the page.
        </div>
      </div>
      <div className="edit-body">
        <table className="plan">
          <thead><tr><th /><th>BOM</th><th>Parts</th><th>Library items</th></tr></thead>
          <tbody>{row("Open now", current)}{row("Backup", backup)}</tbody>
        </table>
      </div>
      <div className="m-foot">
        <button className="btn" autoFocus onClick={onClose}>Cancel</button>
        <button className="btn danger" onClick={onReplace}>Replace with backup</button>
      </div>
    </Modal>
  );
}

export function Notice({ title, message, onClose }) {
  return (
    <Modal onClose={onClose}>
      <div className="m-head">
        <div className="m-title">{title}</div>
        <div className="m-sub">{message}</div>
      </div>
      <div className="m-foot"><button className="btn primary" onClick={onClose}>OK</button></div>
    </Modal>
  );
}

export function PrintDialog({ onPick, onClose }) {
  return (
    <Modal onClose={onClose}>
      <div className="m-head">
        <div className="m-title">Print Indented BOM</div>
        <div className="m-sub">Choose how much of the structure to include in the printout.</div>
      </div>
      <div className="m-opts">
        <Option icon={Icon.layers} title="Fully expanded" onClick={() => onPick("full")}>
          Every level — all sub-assemblies and their parts, indented by level.
        </Option>
        <Option icon={Icon.assembly} title="Top level only" onClick={() => onPick("top")}>
          Just the top-level lines — sub-assemblies shown as single rolled-up lines.
        </Option>
      </div>
      <div className="m-foot"><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

export function SettingsDialog({ library, onAddCategory, onClose }) {
  const [name, setName] = useState("");
  const add = () => {
    if (!name.trim()) return;
    onAddCategory(name.trim());
    setName("");
  };
  return (
    <Modal onClose={onClose}>
      <div className="m-head">
        <div className="m-title">Settings</div>
        <div className="m-sub">Manage the parts library.</div>
      </div>
      <div className="settings-body">
        <div className="set-label">Add Category</div>
        <div className="set-row">
          <input
            className="set-input" placeholder="e.g. Electronics, Adhesives…" aria-label="Category name" value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") add(); }}
          />
          <button className="btn primary" onClick={add}><Icon.folderPlus /> Add</button>
        </div>
        <div className="set-label" style={{ marginTop: 14 }}>Current Categories</div>
        <div className="set-cats">
          {library.map((c) => (
            <div className="set-cat" key={c.id}>
              <span className="sc-name">{c.name}</span>
              <span className="sc-cnt">{c.items.length} item{c.items.length === 1 ? "" : "s"}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="m-foot"><button className="btn primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
}
