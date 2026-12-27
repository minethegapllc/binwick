// Loads and saves what the canvas works on: { tree, library }.
//
// save() is called after every edit, so it writes only what changed since the
// last save. All of it goes in one transaction: a failed save leaves the previous
// one intact.
//
// The tables can hold several BOMs; this opens the first. Before the app offers a
// second one, renaming or dropping a library item must also look after the BOMs
// that aren't open.
import { buildNode, definitionsOf } from "../domain/definitions.js";
import { dedupKey } from "../domain/dedup.js";
import { libraryItems } from "../domain/revisions.js";

const EXTRA_DEFAULTS = { uom: "EA", unit_weight: null, profile: null, thickness: null, finish: null };

// `extra` is only kept when something in it is set, so a plain part compares equal
// before and after a round trip.
function extraFromRow(row) {
  const extra = {};
  for (const [k, dflt] of Object.entries(EXTRA_DEFAULTS)) if (row[k] !== dflt) extra[k] = row[k];
  if (row.custom_json !== "{}") extra.custom = JSON.parse(row.custom_json);
  return Object.keys(extra).length ? extra : null;
}
const scoped = (scope, key) => `${scope}:${key}`; // scope: "lib" or "bom"

export function createWorkspace(db) {
  let bomId = null;
  let partIds = new Map();       // key -> part.id
  let stored = new Map();        // "scope:key" -> definition as JSON
  let storedLibrary = "";        // categories and their items as JSON
  let storedBom = "";            // root and notes as JSON

  async function load() {
    partIds = new Map(); stored = new Map(); storedLibrary = ""; storedBom = ""; bomId = null;
    const [bom] = await db.all("SELECT id, root_part_id, notes FROM bom ORDER BY id LIMIT 1");
    if (!bom) return null;
    bomId = bom.id;

    const keyOf = new Map();
    for (const p of await db.all("SELECT id, part_key FROM part")) {
      partIds.set(p.part_key, p.id);
      keyOf.set(p.id, p.part_key);
    }

    const defs = { lib: new Map(), bom: new Map() }, byId = new Map();
    const rows = await db.all("SELECT * FROM definition WHERE bom_id IS NULL OR bom_id = ?", [bomId]);
    for (const r of rows) {
      const def = {
        kind: r.kind, pn: r.part_number, desc: r.description, rev: r.rev, material: r.material,
        vendor: r.vendor, cost: r.unit_cost, extra: extraFromRow(r), lines: [],
      };
      byId.set(r.id, def);
      defs[r.bom_id === null ? "lib" : "bom"].set(keyOf.get(r.part_id), def);
    }
    const lines = await db.all("SELECT definition_id, part_id, qty, notes FROM definition_line ORDER BY definition_id, position");
    for (const l of lines) byId.get(l.definition_id)?.lines.push({ key: keyOf.get(l.part_id), qty: l.qty, notes: l.notes });
    for (const scope of ["lib", "bom"]) {
      for (const [key, def] of defs[scope]) stored.set(scoped(scope, key), JSON.stringify(def));
    }

    const inLibrary = (key) => defs.lib.get(key);
    const items = await db.all("SELECT part_id, category_id, default_note FROM library_item ORDER BY position");
    const library = (await db.all("SELECT id, name FROM category ORDER BY position")).map((c) => ({
      id: c.id,
      name: c.name,
      items: items.filter((it) => it.category_id === c.id)
        .map((it) => buildNode(keyOf.get(it.part_id), inLibrary, { notes: it.default_note })),
    }));
    const tree = buildNode(keyOf.get(bom.root_part_id), (key) => defs.bom.get(key) ?? defs.lib.get(key), { notes: bom.notes });

    const doc = { tree, library };
    storedLibrary = librarySnapshot(doc);
    storedBom = bomSnapshot(doc);
    return doc;
  }

  const librarySnapshot = (doc) => JSON.stringify(
    doc.library.map((c) => [c.id, c.name, c.items.map((it) => [dedupKey(it.pn), it.notes || ""])]),
  );
  const bomSnapshot = (doc) => JSON.stringify([dedupKey(doc.tree.pn), doc.tree.notes || ""]);

  // Everything that should be stored for this document.
  function wanted(doc) {
    const out = new Map();
    const lib = definitionsOf(libraryItems(doc.library));
    for (const [key, def] of lib) out.set(scoped("lib", key), def);
    for (const [key, def] of definitionsOf([doc.tree])) {
      if (JSON.stringify(def) !== JSON.stringify(lib.get(key))) out.set(scoped("bom", key), def);
    }
    return out;
  }

  async function save(doc) {
    const next = wanted(doc);
    const nextStored = new Map([...next].map(([k, def]) => [k, JSON.stringify(def)]));
    const changed = [...next].filter(([k]) => stored.get(k) !== nextStored.get(k));
    const dropped = [...stored.keys()].filter((k) => !next.has(k));
    const library = librarySnapshot(doc), bom = bomSnapshot(doc);
    if (!changed.length && !dropped.length && library === storedLibrary && bom === storedBom) return;

    // Work on copies: if the transaction fails, what we think is stored must not move.
    const ids = new Map(partIds);
    let savedBomId = bomId;
    await db.tx(async () => {
      const partId = async (key) => {
        if (!ids.has(key)) {
          const [row] = await db.all("INSERT INTO part (part_key) VALUES (?) RETURNING id", [key]);
          ids.set(key, row.id);
        }
        return ids.get(key);
      };

      const rootId = await partId(dedupKey(doc.tree.pn));
      if (savedBomId === null) {
        const [row] = await db.all("INSERT INTO bom (root_part_id, notes) VALUES (?, ?) RETURNING id", [rootId, doc.tree.notes || ""]);
        savedBomId = row.id;
      } else {
        await db.run("UPDATE bom SET root_part_id = ?, notes = ?, updated_at = datetime('now') WHERE id = ?", [rootId, doc.tree.notes || "", savedBomId]);
      }

      for (const k of [...dropped, ...changed.map(([c]) => c)]) {
        if (!stored.has(k)) continue;
        const scope = k.slice(0, 3);
        await db.run("DELETE FROM definition WHERE part_id = ? AND bom_id IS ?", [ids.get(k.slice(4)), scope === "lib" ? null : savedBomId]);
      }
      for (const [k, def] of changed) {
        const x = { ...EXTRA_DEFAULTS, ...def.extra };
        const [row] = await db.all(
          `INSERT INTO definition (part_id, bom_id, kind, part_number, description, rev, material, vendor,
             unit_cost, uom, unit_weight, profile, thickness, finish, custom_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
          [await partId(k.slice(4)), k.startsWith("lib") ? null : savedBomId, def.kind, def.pn, def.desc, def.rev,
            def.material, def.vendor, def.cost, x.uom, x.unit_weight, x.profile, x.thickness, x.finish,
            JSON.stringify(x.custom ?? {})],
        );
        for (const [i, l] of def.lines.entries()) {
          await db.run("INSERT INTO definition_line (definition_id, position, part_id, qty, notes) VALUES (?, ?, ?, ?, ?)",
            [row.id, i, await partId(l.key), l.qty, l.notes]);
        }
      }

      if (library !== storedLibrary) {
        await db.run("DELETE FROM library_item");
        await db.run("DELETE FROM category");
        for (const [i, c] of doc.library.entries()) {
          await db.run("INSERT INTO category (id, name, position) VALUES (?, ?, ?)", [c.id, c.name, i]);
          for (const [j, it] of c.items.entries()) {
            await db.run("INSERT INTO library_item (part_id, category_id, position, default_note) VALUES (?, ?, ?, ?)",
              [await partId(dedupKey(it.pn)), c.id, j, it.notes || ""]);
          }
        }
      }

      // Forget numbers nothing uses any more, such as SA-NEW-1 after a rename.
      const orphans = await db.all(`DELETE FROM part WHERE id NOT IN (SELECT part_id FROM definition)
        AND id NOT IN (SELECT part_id FROM definition_line) AND id NOT IN (SELECT part_id FROM library_item)
        AND id NOT IN (SELECT root_part_id FROM bom) RETURNING part_key`);
      orphans.forEach((o) => ids.delete(o.part_key));
    });
    partIds = ids; stored = nextStored; storedLibrary = library; storedBom = bom; bomId = savedBomId;
  }

  return { load, save };
}
