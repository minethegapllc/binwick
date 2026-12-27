import assert from "node:assert/strict";
import { test } from "node:test";
import { findPn, insertInto, mapAll } from "../../src/domain/bomTree.js";
import { fromLibrary, master, status } from "../../src/domain/revisions.js";
import { backupToJson, readBackup } from "../../src/io/backup.js";
import { sampleDoc } from "../../src/sampleData.js";

const text = (doc) => JSON.stringify(backupToJson(doc));
// Everything except ids and open/closed state.
const content = ({ id, collapsed, children, ...n }) => ({ ...n, extra: n.extra ?? null, children: children?.map(content) });
const all = (d) => ({ tree: content(d.tree), library: d.library.map((c) => ({ id: c.id, name: c.name, items: c.items.map(content) })) });

test("a backup holds everything, including edits not saved to the library", () => {
  let tree = insertInto(sampleDoc.tree, sampleDoc.tree.id, fromLibrary(sampleDoc.tree, master(sampleDoc.library, "SA-1000")));
  tree = mapAll(tree, (n) => (n.pn === "HW-2220" ? { ...n, cost: 0.0125, rev: "C", extra: { unit_weight: 0.5, custom: { bin: "A4" } } } : n));
  const doc = { tree, library: [...sampleDoc.library, { id: "cat-x", name: "Empty one", items: [] }] };
  const back = readBackup(text(doc)).doc;
  assert.deepEqual(all(back), all(doc));
  assert.equal(status(back.library, findPn(back.tree, "HW-2220")), "changed");
  assert.equal(status(back.library, findPn(back.tree, "HW-2230")), "saved");
});

test("backups made under the app's earlier names still open", () => {
  for (const name of ["benchtree/", "bom-forge/"]) {
    const old = text(sampleDoc).replaceAll("binwick/", name);
    assert.ok(old.includes(name));
    assert.deepEqual(all(readBackup(old).doc), all(sampleDoc));
  }
});

test("files that aren't a usable backup are refused with a reason", () => {
  const broken = (fn) => { const f = JSON.parse(text(sampleDoc)); fn(f); return () => readBackup(JSON.stringify(f)); };
  assert.throws(() => readBackup("Level,Part Number"), /isn't a Binwick backup/);
  assert.throws(() => readBackup("null"), /isn't a Binwick backup/);
  assert.throws(() => readBackup(text(sampleDoc).slice(0, 900)), /isn't a Binwick backup/);
  assert.throws(broken((f) => { f.format_version = 2; }), /newer version/);
  assert.throws(broken((f) => { delete f.library; }), /damaged/);
  assert.throws(broken((f) => { delete f.bom.items; }), /damaged/);
  assert.throws(broken((f) => { f.library.categories = []; }), /no library categories/);
  assert.throws(broken((f) => { f.library.categories[1].items.push(f.library.categories[0].items[0]); }), /library twice/);
  assert.throws(broken((f) => {
    f.bom.items[0].lines.push({ part_number: "SA-1000", qty: 1 });
    f.bom.items.push({ part_number: "SA-1000", kind: "part" });
  }), /a part in one place/);
  assert.throws(broken((f) => { f.library.items.pop(); }), /not defined/);
  assert.throws(broken((f) => { f.bom.items[0].lines[0].qty = "2"; }), /above zero/);
  assert.throws(broken((f) => { f.bom.items[0].lines.push(f.bom.items[0].lines[0]); }), /listed twice/);
});

test("odd values in a hand-edited file can't get into the database", () => {
  const f = JSON.parse(text(sampleDoc));
  Object.assign(f.bom.items[0], { description: { a: 1 }, material: 304, unit_cost: "x", extra: { unit_weight: [], finish: "zinc" } });
  const { tree } = readBackup(JSON.stringify(f)).doc;
  assert.deepEqual([tree.desc, tree.material, tree.cost, tree.extra], ["", "304", 0, { finish: "zinc" }]);
});
