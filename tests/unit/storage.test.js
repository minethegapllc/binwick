// Saving and loading, on the same SQL and code the browser uses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createNodeAdapter, schemaSql } from "../../src/data/adapters/nodeAdapter.js";
import { createAutosave } from "../../src/data/autosave.js";
import { openDatabase } from "../../src/data/db.js";
import { buildMigrations } from "../../src/data/migrations.js";
import { createWorkspace } from "../../src/data/workspace.js";
import { eachNode, find, findPn, freshClone, insertInto, mapAll, removeNode, updateNode } from "../../src/domain/bomTree.js";
import { blocked, indent, outdent, shift, wrap } from "../../src/domain/placement.js";
import { editMaster, fromLibrary, libraryItems, master, saveToLibrary, syncShared } from "../../src/domain/revisions.js";
import { sampleDoc } from "../../src/sampleData.js";

const migrations = buildMigrations(schemaSql);
async function setup() {
  const db = await openDatabase(createNodeAdapter(), migrations);
  const workspace = createWorkspace(db);
  await workspace.save(sampleDoc);
  const count = async (sql, ...params) => Object.values((await db.all(sql, params))[0])[0];
  return { db, workspace, count, reload: () => createWorkspace(db).load() };
}
// What should survive a save: everything except ids and open/closed state.
const content = (n) => ({
  type: n.type, pn: n.pn, desc: n.desc, rev: n.rev, qty: n.qty, material: n.material, vendor: n.vendor,
  cost: n.cost, notes: n.notes, extra: n.extra ?? null, children: n.children?.map(content),
});
const docContent = (d) => ({ tree: content(d.tree), library: d.library.map((c) => ({ ...c, items: c.items.map(content) })) });
const edit = (doc, fn) => syncShared(doc, { ...doc, tree: fn(doc.tree) }).doc;
const withTwoKits = (doc) => {
  const kit = master(doc.library, "SA-1000");
  const inside = insertInto(doc.tree, findPn(doc.tree, "SA-2010").id, fromLibrary(doc.tree, kit));
  return { ...doc, tree: insertInto(inside, inside.id, fromLibrary(inside, kit)) };
};

test("a new database is empty; the sample comes back exactly", async () => {
  const db = await openDatabase(createNodeAdapter(), migrations);
  assert.equal(await createWorkspace(db).load(), null);
  const { reload } = await setup();
  assert.deepEqual(docContent(await reload()), docContent(sampleDoc));
});

test("opening twice doesn't redo migrations; newer data is refused", async () => {
  const { db, count } = await setup();
  await openDatabase(db, migrations);
  assert.equal(await count("SELECT COUNT(*) FROM schema_version"), 1);
  await db.run("INSERT INTO schema_version (version) VALUES (99)");
  await assert.rejects(openDatabase(db, migrations), /newer version/);
});

test("a sub-assembly used twice has its contents stored once", async () => {
  const { workspace, count, reload } = await setup();
  const lines = `SELECT COUNT(*) FROM definition_line l JOIN definition d ON d.id = l.definition_id
    JOIN part p ON p.id = d.part_id WHERE p.part_key = 'sa-1000'`;
  const doc = withTwoKits(sampleDoc);
  await workspace.save(doc);
  assert.equal(await count(lines), 3, "library version only: the BOM uses it unchanged");

  const kit = findPn(doc.tree, "SA-1000");
  const edited = edit(doc, (t) => updateNode(t, kit.children[0].id, (n) => ({ ...n, qty: 5 })));
  await workspace.save(edited);
  assert.equal(await count(lines), 6, "library version plus one BOM version, not one per use");
  const back = await reload();
  const kits = [];
  eachNode(back.tree, (n) => { if (n.pn === "SA-1000") kits.push(n.children.map((c) => c.qty)); });
  assert.deepEqual(kits, [[5, 1, 1], [5, 1, 1]]);
  assert.deepEqual(master(back.library, "SA-1000").children.map((c) => c.qty), [1, 1, 1], "library unchanged until Save to Library");

  await workspace.save(saveToLibrary(edited, findPn(edited.tree, "SA-1000"), null));
  assert.equal(await count(lines), 3, "saved to the library: one version again");
  assert.equal(master((await reload()).library, "SA-1000").rev, "B");
});

test("saving writes only what changed, and nothing when nothing did", async () => {
  const { db, workspace } = await setup();
  let writes = 0;
  const { run, all } = db;
  const isWrite = (sql) => /^\s*(INSERT|UPDATE|DELETE)/.test(sql);
  db.run = (sql, p) => { if (isWrite(sql)) writes++; return run(sql, p); };
  db.all = (sql, p) => { if (isWrite(sql)) writes++; return all(sql, p); };
  await workspace.save(sampleDoc);
  assert.equal(writes, 0);
  await workspace.save({ ...sampleDoc, tree: mapAll(sampleDoc.tree, (n) => (n.pn === "FAB-1030" ? { ...n, cost: 0.0125 } : n)) });
  assert.ok(writes <= 5, `${writes} writes for one cost change`);
});

test("a failed save keeps the last good one, and the next save succeeds", async () => {
  const { db, workspace, reload } = await setup();
  const doc = { ...sampleDoc, tree: { ...sampleDoc.tree, desc: "Changed" } };
  const { all } = db;
  db.all = (sql, p) => (sql.includes("DELETE FROM part") ? Promise.reject(new Error("disk full")) : all(sql, p));
  await assert.rejects(workspace.save(doc), /disk full/);
  db.all = all;
  assert.equal((await reload()).tree.desc, sampleDoc.tree.desc);
  await workspace.save(doc);
  assert.equal((await reload()).tree.desc, "Changed");
});

test("one part number can't be stored twice", async () => {
  const { db } = await setup();
  await assert.rejects(db.run("INSERT INTO part (part_key) VALUES ('cln-0440')"), /UNIQUE/);
});

test("rename, notes, categories, weights and numbers no longer used", async () => {
  const { workspace, count, reload } = await setup();
  let doc = structuredClone(sampleDoc);
  doc.library.push({ id: "cat-x", name: "Adhesives", items: [] });
  doc.tree.notes = "Ship assembled";
  doc.tree = mapAll(doc.tree, (n) => (n.pn === "FAB-1002" ? { ...n, pn: "Fab-1002L", extra: { unit_weight: 2.5, custom: { bin: "A4" } } } : n));
  doc = editMaster(doc, "HW-2220", { ...master(doc.library, "HW-2220"), pn: "HW-2221", rev: "B", notes: "Torque 8 in-lb" });
  await workspace.save(doc);
  assert.deepEqual(docContent(await reload()), docContent(doc));
  assert.equal(await count("SELECT COUNT(*) FROM part WHERE part_key IN ('fab-1002', 'hw-2220')"), 0);
});

test("random edits always come back exactly as they were", async () => {
  const { workspace, reload } = await setup();
  let seed = 11;
  const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
  let doc = withTwoKits(sampleDoc), made = 0;
  for (let i = 0; i < 400; i++) {
    const ids = [];
    eachNode(doc.tree, (n) => ids.push(n.id));
    const id = ids[1 + rnd(ids.length - 1)], { node, parent } = find(doc.tree, id);
    const items = libraryItems(doc.library);
    const ops = [
      () => indent(doc.tree, id).tree,
      () => outdent(doc.tree, id).tree,
      () => shift(doc.tree, id, rnd(2) ? 1 : -1).tree,
      () => updateNode(doc.tree, id, (n) => ({ ...n, qty: 1 + rnd(9), notes: rnd(3) ? n.notes : `note ${i}` })),
      () => {
        const cost = node.type === "part" ? rnd(1000) / 100 : 0;
        return mapAll(doc.tree, (n) => (n.pn === node.pn ? { ...n, desc: `desc ${i}`, cost } : n));
      },
      () => wrap(doc.tree, id, { ...freshClone({ type: "assembly", pn: `SA-R${++made}`, desc: "" }) }).tree,
      () => (ids.length > 25 ? removeNode(doc.tree, id).tree : null),
      () => {
        const line = fromLibrary(doc.tree, items[rnd(items.length)]);
        return blocked(line, parent) ? null : insertInto(doc.tree, parent.id, line);
      },
    ];
    const save = rnd(9) === 8;
    let next;
    try {
      next = save ? saveToLibrary(doc, node, doc.library[rnd(doc.library.length)].id) : null;
      if (!save) { const tree = ops[rnd(ops.length)](); if (tree) next = edit(doc, () => tree); }
    } catch (err) {
      assert.match(err.message, /can't contain itself/); // refused, as in the canvas
    }
    if (!next) continue;
    doc = next;
    await workspace.save(doc);
    if (i % 10 === 0) assert.deepEqual(docContent(await reload()), docContent(doc), `after step ${i}`);
  }
  assert.deepEqual(docContent(await reload()), docContent(doc));
});

test("autosave: one at a time, ends on the newest, retries after an error", async () => {
  const saved = [], states = [];
  let release, fail = false;
  const auto = createAutosave(async (d) => {
    await new Promise((r) => { release = r; });
    if (fail) throw new Error("no space");
    saved.push(d);
  }, (s) => states.push(s));
  const tick = () => new Promise((r) => { setImmediate(r); });
  const finish = async () => { release(); await tick(); };

  auto.queue(1); auto.queue(2); auto.queue(3);
  await finish(); await finish();
  assert.deepEqual(saved, [1, 3]);
  assert.deepEqual(states, ["saving", "saved"]);

  fail = true; auto.queue(4); await finish();
  assert.equal(states.at(-1), "error");
  fail = false; auto.retry(); await finish();
  assert.deepEqual(saved, [1, 3, 4]);
  assert.equal(states.at(-1), "saved");
});
