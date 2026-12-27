// One number, one item: shared sub-assembly contents, library masters, and revs.
//
// A document is { tree, library }. The library holds the saved version of each
// item. The BOM can hold a newer, unsaved version; Save to Library pushes that
// back and raises the rev once.
import { eachNode, findPn, freshClone, mapAll, useCount } from "./bomTree.js";
import { dedupKey as key, samePartNumber as same } from "./dedup.js";

// An assembly's direct contents: which lines, in what order, qty and notes.
const contentsSig = (n) => JSON.stringify(n.children.map((c) => [c.type, key(c.pn), c.qty || 1, c.notes || ""]));

// Everything that belongs to the item rather than to a line.
export function defSig(n) {
  const isAsm = n.type === "assembly";
  return JSON.stringify([
    n.type, n.pn, n.desc, n.rev, n.material || "", n.vendor || "",
    isAsm ? 0 : n.cost || 0, isAsm ? contentsSig(n) : "", n.extra || null,
  ]);
}

// Copy an assembly's lines, reusing matching lines so open/closed state survives.
function mirror(def, lines) {
  const spare = [...lines];
  return def.children.map((d) => {
    const i = spare.findIndex((c) => c.type === d.type && same(c.pn, d.pn));
    return i < 0 ? freshClone(d) : { ...spare.splice(i, 1)[0], qty: d.qty || 1, notes: d.notes || "" };
  });
}

// After an edit, find sub-assemblies whose contents changed and give every other
// occurrence in the BOM the same contents.
export function syncShared(prev, next) {
  const before = new Map();
  eachNode(prev.tree, (n) => { if (n.type === "assembly") before.set(n.id, contentsSig(n)); });
  const edited = new Map();
  eachNode(next.tree, (n) => {
    if (before.has(n.id) && before.get(n.id) !== contentsSig(n)) edited.set(key(n.pn), n);
  });
  if (!edited.size) return { doc: next, updated: [] };

  const hits = new Map();
  const sync = (node) => {
    if (node.type !== "assembly") return node;
    const def = edited.get(key(node.pn));
    let children = node.children;
    if (def && def !== node && contentsSig(def) !== contentsSig(node)) {
      hits.set(def.pn, (hits.get(def.pn) || 0) + 1);
      children = mirror(def, children);
    }
    return { ...node, children: children.map(sync) };
  };
  const tree = sync(next.tree);
  return { doc: { ...next, tree }, updated: [...hits].map(([pn, n]) => ({ pn, n })) };
}

// ---- library masters ----
export const libraryItems = (library) => library.flatMap((c) => c.items);

export function master(library, pn) {
  return libraryItems(library).find((it) => same(it.pn, pn)) || null;
}
// "new" = not in the library, "changed" = differs from it, "saved" = matches it.
export function status(library, node) {
  const m = master(library, node.pn);
  if (!m) return "new";
  return defSig(m) === defSig(node) && sameInside(library, m, node) ? "saved" : "changed";
}
// Items that are in the library only as contents of this assembly count as part of
// it. Items with their own library entry have their own status.
function sameInside(library, a, b) {
  return a.type !== "assembly" || a.children.every((c, i) => (
    master(library, c.pn) || (defSig(c) === defSig(b.children[i]) && sameInside(library, c, b.children[i]))
  ));
}
export function numberTaken(doc, pn) {
  return useCount(doc.tree, pn) > 0 || libraryItems(doc.library).some((it) => useCount(it, pn) > 0);
}

// number -> the node that defines it. The roots themselves win over nested copies.
export function collectDefs(roots) {
  const defs = new Map();
  roots.forEach((r) => { if (!defs.has(key(r.pn))) defs.set(key(r.pn), r); });
  roots.forEach((r) => eachNode(r, (n) => { if (!defs.has(key(n.pn))) defs.set(key(n.pn), n); }));
  return defs;
}
// Rewrite a node so every item in it matches its definition. Line qty/notes stay.
function applyDefs(node, defs, path = []) {
  const def = defs.get(key(node.pn));
  const k = key(def ? def.pn : node.pn);
  if (path.includes(k)) throw new Error(`${def ? def.pn : node.pn} can't contain itself`);
  let n = node;
  if (def && def !== node) {
    n = {
      ...node, pn: def.pn, desc: def.desc, rev: def.rev, material: def.material,
      vendor: def.vendor, cost: def.cost, extra: def.extra,
    };
  }
  if (n.type !== "assembly") return n;
  let children = n.children;
  if (def && def !== node && contentsSig(def) !== contentsSig(node)) children = mirror(def, children);
  return { ...n, children: children.map((c) => applyDefs(c, defs, [...path, k])) };
}

// A fresh line from a library item. If this BOM has its own unsaved version of
// anything in it, that version is used, so one number never means two things.
export function fromLibrary(tree, item) {
  return applyDefs(freshClone(item), collectDefs([tree]));
}

// ---- revs ----
// Letters skip I, O, Q, S, X and Z (ASME Y14.35). Numeric revs count up.
const REV_LETTERS = "ABCDEFGHJKLMNPRTUVWY";
export function nextRev(rev) {
  if (/^\d+$/.test(rev)) return String(Number(rev) + 1).padStart(rev.length, "0");
  if (!/^[A-Z]+$/i.test(rev)) return `${rev}-1`;
  const letters = [...rev.toUpperCase()];
  for (let i = letters.length - 1; i >= 0; i--) {
    const at = REV_LETTERS.indexOf(letters[i]);
    if (at < 0) {
      const later = [...REV_LETTERS].find((c) => c > letters[i]);
      if (later) {
        letters[i] = later;
        return letters.join("");
      }
    } else if (at < REV_LETTERS.length - 1) {
      letters[i] = REV_LETTERS[at + 1];
      return letters.join("");
    }
    letters[i] = "A";
  }
  return "A" + letters.join("");
}

// What "Save to Library" will do: the item itself, plus anything inside it that the
// library knows and that changed. [{ pn, from, to, uses }], the item first. `from`
// is null when the library has never seen the item, not even inside another one.
export function savePlan(doc, node) {
  const plan = [], seen = new Set();
  const known = collectDefs(libraryItems(doc.library));
  eachNode(node, (n) => {
    if (seen.has(key(n.pn))) return;
    seen.add(key(n.pn));
    const lib = known.get(key(n.pn));
    const changed = !!lib && (defSig(lib) !== defSig(n) || status(doc.library, n) === "changed");
    if (n !== node && !changed) return;
    plan.push({
      pn: n.pn,
      from: lib ? lib.rev : null,
      to: changed && lib.rev === n.rev ? nextRev(lib.rev) : n.rev,
      uses: useCount(doc.tree, n.pn),
    });
  });
  return plan;
}
// Other library assemblies that contain any of these numbers. They pick up the
// change; their own revs stay.
export function libraryUsers(library, pns) {
  const keys = new Set(pns.map(key));
  return libraryItems(library).filter((it) => {
    let uses = false;
    eachNode(it, (n) => { if (n !== it && keys.has(key(n.pn))) uses = true; });
    return uses && !keys.has(key(it.pn));
  }).map((it) => it.pn);
}

export function saveToLibrary(doc, node, categoryId) {
  const revs = new Map(savePlan(doc, node).map((p) => [key(p.pn), p.to]));
  const tree = mapAll(doc.tree, (n) => (revs.has(key(n.pn)) ? { ...n, rev: revs.get(key(n.pn)) } : n));
  let { library } = doc;
  if (!master(library, node.pn)) {
    const item = { ...freshClone(findPn(tree, node.pn)), qty: 1 };
    library = library.map((c) => (c.id === categoryId ? { ...c, items: [item, ...c.items] } : c));
  }
  const defs = collectDefs(libraryItems(library));
  revs.forEach((_, k) => defs.set(k, findPn(tree, k)));
  // Parts that live only inside this assembly have no library entry of their own,
  // so their edits are saved along with it.
  eachNode(node, (n) => { if (!master(library, n.pn)) defs.set(key(n.pn), findPn(tree, n.pn)); });
  return {
    tree,
    library: library.map((c) => ({ ...c, items: c.items.map((it) => applyDefs(it, defs)) })),
  };
}

// Library "Edit": replace the item, then every use in the library and this BOM.
export function editMaster(doc, oldPn, item) {
  const libDefs = collectDefs(libraryItems(doc.library)).set(key(oldPn), item);
  const bomDefs = collectDefs([doc.tree]).set(key(oldPn), item);
  return {
    library: doc.library.map((c) => ({
      ...c,
      items: c.items.map((it) => ({ ...applyDefs(it, libDefs), notes: same(it.pn, oldPn) ? item.notes : it.notes })),
    })),
    tree: applyDefs(doc.tree, bomDefs),
  };
}
