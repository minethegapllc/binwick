// The canvas: BOM on the left, details in the middle, library on the right.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MAX_DEPTH, depthOf, extCost, find, freshClone, heightOf, insertInto, isAncestor, mapAll, mergeAssemblies,
  money, partCount, removeNode, setCollapsedAll, uid, updateNode, useCount,
} from "../domain/bomTree.js";
import { samePartNumber as same } from "../domain/dedup.js";
import { blocked, indent, move, outdent, place, resolveGap, shift, visibleRows, wrap } from "../domain/placement.js";
import { editMaster, fromLibrary, numberTaken, savePlan, saveToLibrary } from "../domain/revisions.js";
import { backupToJson, readBackup, summarize } from "../io/backup.js";
import { bomToCsv } from "../io/csv.js";
import { Detail } from "./Detail.jsx";
import {
  CombineDialog, DeleteConfirm, EditItem, Notice, OpenBackup, PrintDialog, SaveConfirm, SettingsDialog,
} from "./Dialogs.jsx";
import { Library } from "./Library.jsx";
import { PrintDoc } from "./PrintDoc.jsx";
import { BomTree, INDENT } from "./Tree.jsx";
import { Icon } from "./icons.jsx";
import { useDocument } from "./useDocument.js";

function download(name, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const SAVE_TEXT = { saved: "Saved in this browser", saving: "Saving…", error: "Not saved" };

export function App({ initialDoc, onChange, saveState, onRetrySave }) {
  const [toasts, setToasts] = useState([]);
  const toast = useCallback((msg) => {
    const id = uid("t");
    setToasts((ts) => [...ts, { id, msg }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 2600);
  }, []);

  const { doc, current, commit, commitTree, setView, undo, redo, canUndo, canRedo } =
    useDocument(initialDoc, { onChange, notify: toast });
  const { tree, library } = doc;

  const [selectedId, setSelectedId] = useState(tree.id);
  const selected = find(tree, selectedId)?.node ?? null;

  const [draggingId, setDraggingId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null); // where the dragged line would land
  const [activeZone, setActiveZone] = useState(null);
  const drag = useRef(null);    // { kind: "tree", id, startX, level } or { kind: "lib", item }
  const dropRef = useRef(null); // dropTarget, readable before a re-render

  const [menu, setMenu] = useState(null);           // { x, y, items: [{ icon, label, run }] }
  const [editing, setEditing] = useState(null);     // { mode: "edit" | "copy", item, categoryId, pn? }
  const [savingId, setSavingId] = useState(null);   // line being saved to the library
  const [deletingId, setDeletingId] = useState(null);
  const [combine, setCombine] = useState(null);     // { srcId, dstId, srcPn, dstPn }
  const [showPrint, setShowPrint] = useState(false);
  const [printScope, setPrintScope] = useState(null); // "full" | "top"
  const [showSettings, setShowSettings] = useState(false);
  const [backup, setBackup] = useState(null);       // { name, doc, savedAt } or { name, error }
  const backupInput = useRef(null);
  const saving = savingId && find(tree, savingId)?.node;
  const deleting = deletingId && find(tree, deletingId)?.node;

  // ---- editing ----
  // An item's details reach every line in this BOM with that number. The library
  // changes only on Save to Library. Returns whether the value was taken.
  const onField = (id, field, value) => {
    const d = current.current;
    const { node } = find(d.tree, id);
    if (field === "notes") return commitTree((t) => updateNode(t, id, (n) => ({ ...n, notes: value })));
    if (field === "rev" && !value) { toast("Rev is required"); return false; }
    if (field === "pn") {
      if (!value) { toast("Part number is required"); return false; }
      if (!same(value, node.pn) && numberTaken(d, value)) {
        toast(`${value} already exists. Part numbers must be unique`);
        return false;
      }
    }
    if (field === "cost") {
      const cost = value.replace(/[$,\s]/g, "");
      if (cost === "" || !(Number(cost) >= 0)) { toast("Unit cost must be a number"); return false; }
      value = Number(cost);
    }
    if (node[field] === value) return false;
    const uses = useCount(d.tree, node.pn);
    const ok = commitTree((t) => mapAll(t, (n) => (same(n.pn, node.pn) ? { ...n, [field]: value } : n)));
    if (ok && uses > 1) toast(`Updated ${node.pn} on all ${uses} lines`);
    return ok;
  };
  const onQty = (id, qty) => {
    if (find(current.current.tree, id).node.qty !== qty) commitTree((t) => updateNode(t, id, (n) => ({ ...n, qty })));
  };
  const requestDelete = (id) => { if (id !== tree.id) setDeletingId(id); };
  const confirmDelete = () => {
    if (commitTree((t) => removeNode(t, deleting.id).tree)) toast(`Deleted ${deleting.pn}`);
    setDeletingId(null);
  };
  const onToggle = (id) => setView((t) => updateNode(t, id, (n) => ({ ...n, collapsed: !n.collapsed })));

  // ---- new items ----
  const blankSubassy = () => {
    let k = 1;
    while (numberTaken(current.current, `SA-NEW-${k}`)) k++;
    return {
      id: uid("a"), type: "assembly", pn: `SA-NEW-${k}`, rev: "A", desc: "New Sub-Assembly",
      qty: 1, material: "", vendor: "", cost: 0, notes: "", collapsed: false, children: [],
    };
  };
  const copyNumber = (pn) => {
    let k = 1, copy = `${pn}-COPY`;
    while (numberTaken(current.current, copy)) copy = `${pn}-COPY${++k}`;
    return copy;
  };
  // Put the cursor in the part number so a new item can be named right away.
  const focusPartNumber = () => setTimeout(() => {
    const el = document.querySelector(".d-pn");
    if (el) { el.focus(); window.getSelection().selectAllChildren(el); }
  }, 30);

  const newSubassy = () => {
    const a = blankSubassy();
    commitTree((t) => insertInto(t, t.id, a));
    setSelectedId(a.id);
    toast("New sub-assembly added");
  };
  const createSubassy = (node) => {
    const a = blankSubassy();
    const r = wrap(current.current.tree, node.id, a);
    if (r.error) { toast(r.error); return; }
    if (!commitTree(() => r.tree)) return;
    setSelectedId(a.id);
    toast(`${node.pn} is now inside ${a.pn}`);
    focusPartNumber();
  };
  const copyLine = (node) => {
    const { parent } = find(current.current.tree, node.id);
    const copy = { ...freshClone(node), pn: copyNumber(node.pn), rev: "A", qty: 1 };
    if (!commitTree((t) => place(t, copy, parent.id, node.id))) return;
    setSelectedId(copy.id);
    toast(`Created ${copy.pn} from ${node.pn}`);
    focusPartNumber();
  };

  // ---- library ----
  const saveEdit = (item) => {
    const { mode, item: original, categoryId } = editing;
    if ((mode === "copy" || !same(item.pn, original.pn)) && numberTaken(current.current, item.pn)) return `${item.pn} already exists`;
    if (mode === "copy") {
      commit((d) => ({
        ...d,
        library: d.library.map((c) => (
          c.id === categoryId ? { ...c, items: c.items.flatMap((it) => (it.pn === original.pn ? [it, item] : [it])) } : c
        )),
      }));
      toast(`Added ${item.pn} to the library`);
    } else {
      const n = useCount(tree, original.pn);
      if (!commit((d) => editMaster(d, original.pn, item))) return "That change isn't allowed in this BOM";
      toast(`${item.pn} is now rev ${item.rev} in the library${n ? ` and ${n} place${n === 1 ? "" : "s"} in this BOM` : ""}`);
    }
    setEditing(null);
    return null;
  };
  const onSaveToLibrary = (node, categoryId) => {
    const plan = savePlan(current.current, node);
    if (commit((d) => saveToLibrary(d, node, categoryId))) {
      toast(`Saved ${plan.map((p) => `${p.pn} rev ${p.to}`).join(", ")}`);
    }
    setSavingId(null);
  };
  const addCategory = (name) => {
    const id = `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    commit((d) => ({ ...d, library: [...d.library, { id, name, items: [] }] }));
    toast(`Added category “${name}”`);
  };

  // ---- right-click menus ----
  const openMenu = (e, items) => {
    e.preventDefault(); e.stopPropagation();
    setMenu({
      items,
      x: Math.min(e.clientX, window.innerWidth - 290),
      y: Math.min(e.clientY, window.innerHeight - 20 - items.length * 34),
    });
  };
  const onMenu = (e, node) => {
    if (node.id === tree.id) return;
    setSelectedId(node.id);
    const isPart = node.type === "part";
    openMenu(e, [
      ...(isPart ? [{ icon: "assembly", label: "Create sub-assy", run: () => createSubassy(node) }] : []),
      { icon: "layers", label: `Copy and create new ${node.pn}`, run: () => copyLine(node) },
      { icon: "trash", label: isPart ? "Delete part" : "Delete sub-assembly", run: () => requestDelete(node.id) },
    ]);
  };
  const onLibMenu = (e, item, categoryId) => openMenu(e, [
    { icon: "settings", label: "Edit", run: () => setEditing({ mode: "edit", item, categoryId }) },
    {
      icon: "layers", label: `Copy and create new ${item.pn}`,
      run: () => setEditing({ mode: "copy", item, categoryId, pn: copyNumber(item.pn) }),
    },
  ]);
  // Menu key or Shift+F10 while the tree has focus: open on the selected line.
  const onTreeMenu = (e) => {
    const row = document.querySelector(".trow.sel");
    if (!selected || !row || e.target !== e.currentTarget || e.button === 2) return;
    const r = row.getBoundingClientRect();
    onMenu({
      clientX: r.left + 60, clientY: r.bottom,
      preventDefault: () => e.preventDefault(), stopPropagation: () => e.stopPropagation(),
    }, selected);
  };
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (e.type !== "keydown" || e.key === "Escape") setMenu(null); };
    const events = ["pointerdown", "keydown", "wheel", "resize", "blur"];
    events.forEach((n) => window.addEventListener(n, close));
    return () => events.forEach((n) => window.removeEventListener(n, close));
  }, [menu]);

  // ---- drag and drop ----
  const onRowDragStart = (e, id) => {
    // Sideways movement changes level, but only when dragging within the tree.
    const fromTree = e.currentTarget.classList.contains("trow");
    drag.current = { kind: "tree", id, startX: fromTree ? e.clientX : null, level: depthOf(tree, id) };
    setDraggingId(id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  };
  const onLibDragStart = (e, item) => {
    drag.current = { kind: "lib", item, startX: null };
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", item.pn);
  };
  const onDragEnd = () => {
    drag.current = null; dropRef.current = null;
    setDraggingId(null); setDropTarget(null); setActiveZone(null);
  };
  const onTreeDragLeave = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) { dropRef.current = null; setDropTarget(null); }
  };

  // node is the row under the pointer, or null for the empty space below the rows.
  const onRowDragOver = (e, node) => {
    const info = drag.current;
    if (!info) return;
    e.stopPropagation();
    const isMove = info.kind === "tree";
    const height = heightOf(isMove ? find(tree, info.id).node : info.item);
    const rows = visibleRows(tree, isMove ? info.id : null);
    const box = e.currentTarget.getBoundingClientRect();
    const fraction = node ? (e.clientY - box.top) / box.height : 1;

    let i = node ? rows.findIndex((r) => r.node.id === node.id) : rows.length - 1;
    const overItself = i < 0;
    if (overItself) {
      // Over its own row or contents: same gap, so only the level can change.
      const all = visibleRows(tree, null);
      const above = all[all.findIndex((r) => r.node.id === info.id) - 1];
      i = rows.findIndex((r) => r.node.id === above.node.id);
    }
    const row = rows[i];

    let target;
    const onMiddle = node && fraction > 0.28 && fraction < 0.72;
    if (!overItself && onMiddle && row.node.type === "assembly" && row.level + 1 + height <= MAX_DEPTH) {
      target = { kind: "into", id: row.node.id };
    } else {
      if (!overItself && fraction <= 0.5 && row.parent) i -= 1;
      const wanted = info.startX !== null
        ? info.level + Math.round((e.clientX - info.startX) / INDENT)
        : Math.min(row.level, Math.max(1, Math.floor((e.clientX - box.left - 8) / INDENT)));
      target = resolveGap(rows, i, wanted, height);
    }
    dropRef.current = target;
    setDropTarget((cur) => (JSON.stringify(cur) === JSON.stringify(target) ? cur : target));
    if (target) {
      e.preventDefault();
      e.dataTransfer.dropEffect = isMove ? "move" : "copy";
    }
  };

  // Select a line after it was placed. If it combined with a line already there,
  // select that one and say so.
  const landed = (id, pn, parentId, msg) => {
    const t = current.current.tree;
    if (find(t, id)) {
      setSelectedId(id);
      if (msg) toast(msg);
      return;
    }
    const survivor = find(t, parentId).node.children.find((c) => same(c.pn, pn));
    setSelectedId(survivor.id);
    toast(`Combined with existing ${pn}, now ×${survivor.qty}`);
  };

  const onRowDrop = (e) => {
    e.preventDefault(); e.stopPropagation();
    const info = drag.current, target = dropRef.current;
    onDragEnd();
    if (!info || !target) return;
    if (target.kind === "into") { dropInto(info, target.id); return; }

    const parent = find(tree, target.parentId).node;
    if (info.kind === "lib") {
      const line = fromLibrary(tree, info.item);
      const no = blocked(line, parent);
      if (no) { toast(no); return; }
      if (commitTree((t) => place(t, line, target.parentId, target.afterId))) {
        landed(line.id, line.pn, target.parentId, `Added ${line.pn} under ${target.parentPn}`);
      }
      return;
    }
    const f = find(tree, info.id);
    const above = f.parent.children[f.index - 1]?.id ?? null;
    if (f.parent.id === target.parentId && above === target.afterId) return; // back where it was
    const no = blocked(f.node, parent, f.parent);
    if (no) { toast(no); return; }
    if (commitTree((t) => move(t, info.id, target.parentId, target.afterId))) {
      landed(info.id, f.node.pn, target.parentId, `Moved ${f.node.pn} under ${target.parentPn}`);
    }
  };

  // Dropped onto an assembly, in the tree or in the center column.
  const dropInto = (info, asmId) => {
    const dst = find(tree, asmId);
    const from = info.kind === "tree" ? find(tree, info.id) : null;
    const src = from ? from.node : fromLibrary(tree, info.item);

    // Dropped onto the same sub-assembly: that means more of it. Not when both
    // lines sit in matching copies of one assembly, which already agree.
    const matchingCopies = from && from.parent.id !== dst.parent?.id && same(from.parent.pn, dst.parent?.pn);
    if (same(src.pn, dst.node.pn) && !matchingCopies) {
      const qty = dst.node.qty + src.qty;
      const ok = commitTree((t) => updateNode(from ? removeNode(t, info.id).tree : t, asmId, (n) => ({ ...n, qty })));
      if (ok) { setSelectedId(asmId); toast(`Combined with existing ${dst.node.pn}, now ×${qty}`); }
      return;
    }
    if (from?.parent.id === asmId) return;
    if (depthOf(tree, asmId) + 1 + heightOf(src) > MAX_DEPTH) { toast(`Can't go deeper than level ${MAX_DEPTH}`); return; }
    const no = blocked(src, dst.node, from?.parent);
    if (no) { toast(no); return; }
    if (from && src.type === "assembly" && asmId !== tree.id) {
      setCombine({ srcId: info.id, dstId: asmId, srcPn: src.pn, dstPn: dst.node.pn });
      return;
    }
    if (commitTree((t) => insertInto(from ? removeNode(t, info.id).tree : t, asmId, src))) {
      landed(src.id, src.pn, asmId, `${from ? "Moved" : "Added"} ${src.pn} ${from ? "into" : "to"} ${dst.node.pn}`);
    }
  };
  const onZoneDragOver = (e, asmId) => {
    const info = drag.current;
    if (!info || (info.kind === "tree" && isAncestor(tree, info.id, asmId))) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = info.kind === "lib" ? "copy" : "move";
    setActiveZone(asmId);
  };
  const onZoneDrop = (e, asmId) => {
    e.preventDefault();
    const info = drag.current;
    onDragEnd();
    if (info) dropInto(info, asmId);
  };

  const doMerge = () => {
    if (commitTree((t) => mergeAssemblies(t, combine.srcId, combine.dstId))) toast(`Merged ${combine.srcPn} into ${combine.dstPn}`);
    setSelectedId(combine.dstId);
    setCombine(null);
  };
  const doNest = () => {
    const { node } = find(tree, combine.srcId);
    if (commitTree((t) => insertInto(removeNode(t, combine.srcId).tree, combine.dstId, node))) {
      toast(`Nested ${combine.srcPn} inside ${combine.dstPn}`);
    }
    setSelectedId(combine.dstId);
    setCombine(null);
  };

  // ---- keyboard ----
  const apply = (op, ...args) => {
    const before = current.current.tree;
    const f = find(before, selectedId);
    const r = op(before, selectedId, ...args);
    if (r.error) { toast(r.error); return; }
    if (!r.tree || !commitTree(() => r.tree)) return;
    if (!find(current.current.tree, selectedId)) {
      // It combined with a line where it went: outdent goes to the assembly one
      // level up, indent into the assembly above.
      const home = op === outdent ? find(before, f.parent.id).parent : f.parent.children[f.index - 1];
      landed(selectedId, f.node.pn, home.id);
    }
  };
  const onTreeKey = (e) => {
    const rows = visibleRows(tree, null);
    const at = rows.findIndex((r) => r.node.id === selectedId);
    if (e.key === "Tab") apply(e.shiftKey ? outdent : indent);
    else if (e.altKey && e.key === "ArrowUp") apply(shift, -1);
    else if (e.altKey && e.key === "ArrowDown") apply(shift, 1);
    else if (e.key === "ArrowUp") { if (at > 0) setSelectedId(rows[at - 1].node.id); }
    else if (e.key === "ArrowDown") { if (at < rows.length - 1) setSelectedId(rows[at + 1].node.id); }
    else if (e.key === "Delete") requestDelete(selectedId);
    else if (e.key === "Escape") e.currentTarget.blur(); // lets Tab leave the tree
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.target.isContentEditable || e.target.tagName === "INPUT") return;
      if (document.querySelector("[role=dialog]")) return;
      const k = e.key.toLowerCase();
      if (k !== "z" && k !== "y") return;
      e.preventDefault();
      if (k === "y" || e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- output ----
  const exportCsv = () => {
    download(`${tree.pn}_indented.csv`, "text/csv;charset=utf-8", bomToCsv(tree));
    toast("Exported indented BOM (CSV)");
  };

  // ---- backup ----
  const saveBackup = () => {
    const day = new Date().toLocaleDateString("en-CA"); // 2026-01-31
    download(`${tree.pn}_backup_${day}.json`, "application/json", JSON.stringify(backupToJson(doc), null, 2));
    toast("Backup file downloaded");
  };
  const pickBackup = async (e) => {
    const input = e.currentTarget, [file] = input.files;
    if (!file) return;
    try {
      setBackup({ ...readBackup(await file.text()), name: file.name });
    } catch (err) {
      setBackup({ name: file.name, error: err.message });
    }
    input.value = ""; // so the same file can be picked again
  };
  const replaceWithBackup = () => {
    if (commit(() => backup.doc)) {
      setSelectedId(backup.doc.tree.id);
      toast(`Opened ${backup.name}`);
    }
    setBackup(null);
  };
  useEffect(() => {
    if (!printScope) return undefined;
    const done = () => setPrintScope(null);
    window.addEventListener("afterprint", done);
    const timer = setTimeout(() => window.print(), 120); // after the print layout renders
    return () => { window.removeEventListener("afterprint", done); clearTimeout(timer); };
  }, [printScope]);

  const dnd = {
    draggingId, dropTarget, onMenu, onRowDragStart, onLibDragStart, onDragEnd, onRowDragOver, onRowDrop,
    onZoneDragOver, onZoneDrop, onZoneDragLeave: () => setActiveZone(null),
  };

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">
          <div className="mark">B</div>
          <div>
            <div className="title">Binwick</div>
            <div className="sub" title={`${tree.pn} — ${tree.desc}`}>{tree.pn} — {tree.desc}</div>
          </div>
        </div>
        <div className={"save-state " + saveState.status} role="status" title={saveState.message}>
          {SAVE_TEXT[saveState.status]}
          {saveState.status === "error" && <button className="btn" onClick={onRetrySave}>Try again</button>}
        </div>
        <div className="spacer" />
        <div className="stat"><div className="k">Line Items</div><div className="v">{partCount(tree)}</div></div>
        <div className="stat"><div className="k">Rolled-Up Cost</div><div className="v total" style={{ color: "var(--accent)" }}>{money(extCost(tree))}</div></div>
        <button className="btn" onClick={newSubassy}><Icon.plus /> New Sub-Assy</button>
        <button className="btn" title="Print" onClick={() => setShowPrint(true)}><Icon.printer /> <span className="lbl">Print</span></button>
        <button className="btn" aria-label="Save backup" title="Save backup: your BOM and library in one file" onClick={saveBackup}><Icon.save /> <span className="lbl">Save backup</span></button>
        <button className="btn" aria-label="Open backup" title="Open backup" onClick={() => backupInput.current.click()}><Icon.folderOpen /> <span className="lbl">Open backup</span></button>
        <input ref={backupInput} type="file" accept=".json,application/json" hidden aria-label="Backup file" onChange={pickBackup} />
        <button className="btn primary" aria-label="Export CSV" title="Export CSV" onClick={exportCsv}><Icon.download /> <span className="export-lbl">Export CSV</span></button>
        <button className="icon-btn" title="Settings" onClick={() => setShowSettings(true)} style={{ width: 34, height: 34 }}><Icon.settings /></button>
      </div>

      <div className="cols">
        <div className="panel">
          <div className="head">
            <div className="h-title">Indented BOM</div>
            <div className="spacer" />
            <button className="icon-btn" title="Outdent (Shift+Tab)" onClick={() => apply(outdent)}><Icon.outdent /></button>
            <button className="icon-btn" title="Indent (Tab)" onClick={() => apply(indent)}><Icon.indent /></button>
            <span className="tsep" />
            <button className="icon-btn" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}><Icon.undo /></button>
            <button className="icon-btn" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={redo}><Icon.redo /></button>
            <span className="tsep" />
            <button className="icon-btn" title="Expand all" onClick={() => setView((t) => setCollapsedAll(t, false))}><Icon.expand /></button>
            <button className="icon-btn" title="Collapse all" onClick={() => setView((t) => setCollapsedAll(t, true))}><Icon.collapse /></button>
          </div>
          <div className="col-headrow">
            <span style={{ width: 36 }} />
            <span className="desc">Part / Description</span>
            <span className="rev">Rev</span>
            <span className="qty">Qty</span>
            <span className="cost">Ext Cost</span>
            <span style={{ width: 20 }} />
          </div>
          <div
            className="body tree-body" tabIndex={0} aria-label="Indented BOM"
            onKeyDown={onTreeKey} onContextMenu={onTreeMenu}
            onDragOver={(e) => onRowDragOver(e, null)} onDrop={onRowDrop} onDragLeave={onTreeDragLeave}
          >
            <BomTree
              tree={tree} library={library} selectedId={selectedId} onSelect={setSelectedId}
              onToggle={onToggle} onRequestDelete={requestDelete} dnd={dnd}
            />
          </div>
          <div className="tree-hint">
            <b>Drag</b> up/down to move, sideways to change level · <b>Tab</b> / <b>Shift+Tab</b> indent · <b>Alt+↑↓</b> reorder
            {" "}· <b>Right-click</b> for more · <b>*</b> not saved to library
          </div>
        </div>

        <div className="panel">
          <div className="head">
            <div className="h-title">{selected ? (selected.type === "assembly" ? "Sub-Assembly" : "Part") + " Detail" : "Detail"}</div>
            <div className="h-sub">{selected?.pn}</div>
          </div>
          <div className="body detail-body">
            <Detail
              tree={tree} library={library} node={selected} onSelect={setSelectedId} onField={onField} onQty={onQty}
              onDelete={requestDelete} onSaveToLib={setSavingId} onInvalid={toast} dnd={dnd} dropActive={!!selected && activeZone === selected.id}
            />
          </div>
        </div>

        <div className="panel">
          <div className="head">
            <div className="h-title">Parts Library</div>
            <div className="spacer" />
            <div className="h-sub">drag to add · right-click to edit</div>
          </div>
          <Library library={library} dnd={dnd} onMenu={onLibMenu} />
        </div>
      </div>

      {menu && (
        <div className="ctx" role="menu" style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
          {menu.items.map((m, i) => {
            const MenuIcon = Icon[m.icon];
            return (
              <button key={m.label} role="menuitem" autoFocus={i === 0} onClick={() => { setMenu(null); m.run(); }}>
                <MenuIcon /> <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      )}
      {editing && <EditItem {...editing} doc={doc} onSave={saveEdit} onClose={() => setEditing(null)} />}
      {saving && <SaveConfirm node={saving} doc={doc} onSave={onSaveToLibrary} onClose={() => setSavingId(null)} />}
      {combine && <CombineDialog srcPn={combine.srcPn} dstPn={combine.dstPn} onMerge={doMerge} onNest={doNest} onClose={() => setCombine(null)} />}
      {deleting && <DeleteConfirm node={deleting} onDelete={confirmDelete} onClose={() => setDeletingId(null)} />}
      {showPrint && <PrintDialog onPick={(scope) => { setShowPrint(false); setPrintScope(scope); }} onClose={() => setShowPrint(false)} />}
      {showSettings && <SettingsDialog library={library} onAddCategory={addCategory} onClose={() => setShowSettings(false)} />}
      {backup?.doc && (
        <OpenBackup
          current={summarize(doc)} backup={summarize(backup.doc)} savedAt={backup.savedAt}
          onReplace={replaceWithBackup} onClose={() => setBackup(null)}
        />
      )}
      {backup?.error && <Notice title={`Couldn't open ${backup.name}`} message={`${backup.error} Nothing was changed.`} onClose={() => setBackup(null)} />}
      {printScope && createPortal(<PrintDoc tree={tree} scope={printScope} />, document.body)}

      <div className="toast-wrap" role="status">
        {toasts.map((t) => <div className="toast" key={t.id}><Icon.check /> {t.msg}</div>)}
      </div>
    </div>
  );
}
