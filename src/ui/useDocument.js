// The document being edited, with undo and redo.
//
// Every edit goes through commit(), which keeps repeated sub-assemblies matched,
// enforces the depth limit, and reports the new document for saving.
import { useCallback, useRef, useState } from "react";
import { MAX_DEPTH, eachNode, heightOf, mapAll } from "../domain/bomTree.js";
import { syncShared } from "../domain/revisions.js";

const UNDO_LIMIT = 100;

export function useDocument(initial, { onChange, notify }) {
  const [doc, setDoc] = useState(initial);
  const ref = useRef(doc); // the current document, for handlers that run before a re-render
  const past = useRef([]), future = useRef([]);

  const show = useCallback((next) => { ref.current = next; setDoc(next); }, []);

  // fn takes the document and returns a new one. Returns whether it was accepted.
  const commit = (fn) => {
    const cur = ref.current;
    let raw;
    try { raw = fn(cur); } catch (err) { notify(`Not allowed: ${err.message}`); return false; }
    if (raw === cur) return false;
    const { doc: next, updated } = syncShared(cur, raw);
    const height = heightOf(next.tree);
    if (height > MAX_DEPTH && height > heightOf(cur.tree)) {
      notify(`Not allowed: a shared sub-assembly elsewhere would go past level ${MAX_DEPTH}`);
      return false;
    }
    past.current = [...past.current, cur].slice(-UNDO_LIMIT);
    future.current = [];
    show(next);
    onChange(next);
    updated.forEach((u) => notify(`Also updated ${u.pn} in ${u.n} other place${u.n === 1 ? "" : "s"}`));
    return true;
  };

  const step = (from, to) => {
    if (!from.current.length) return;
    const cur = ref.current, target = from.current.pop();
    to.current.push(cur);
    // Undo changes the BOM, not which sections are open.
    const collapsed = new Map();
    eachNode(cur.tree, (n) => collapsed.set(n.id, n.collapsed));
    const next = {
      ...target,
      tree: mapAll(target.tree, (n) => (collapsed.has(n.id) ? { ...n, collapsed: collapsed.get(n.id) } : n)),
    };
    show(next);
    onChange(next);
  };

  return {
    doc,
    current: ref,
    commit,
    commitTree: (fn) => commit((d) => ({ ...d, tree: fn(d.tree) })),
    // Opening and closing sections: not an edit, so no undo step and no save.
    setView: (fn) => show({ ...ref.current, tree: fn(ref.current.tree) }),
    undo: () => step(past, future),
    redo: () => step(future, past),
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
