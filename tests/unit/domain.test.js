import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { costText, extCost, find, findPn, mapAll, mergeAssemblies, updateNode } from "../../src/domain/bomTree.js";
import { dedupKey, normalizePartNumber } from "../../src/domain/dedup.js";
import { libraryUsers, master, nextRev, savePlan, saveToLibrary, status } from "../../src/domain/revisions.js";
import { extWeight } from "../../src/domain/rollup.js";
import { bomToCsv } from "../../src/io/csv.js";
import { bomFromJson, bomToJson } from "../../src/io/json.js";
import { insertInto } from "../../src/domain/bomTree.js";
import { fromLibrary } from "../../src/domain/revisions.js";
import { sampleDoc } from "../../src/sampleData.js";

const sampleFile = () => JSON.parse(readFileSync(new URL("../../samples/sample-bom.json", import.meta.url), "utf8"));

test("part numbers ignore case and stray spaces", () => {
  assert.equal(dedupKey(" pn-100 "), dedupKey("PN-100"));
  assert.equal(normalizePartNumber("PN \u00a0 100"), "PN 100");
});

test("revs skip the letters ASME Y14.35 leaves out", () => {
  const next = { A: "B", H: "J", N: "P", P: "R", R: "T", W: "Y", Y: "AA", AY: "BA", YY: "AAA", Z: "AA", BZ: "CA", 1: "2", "09": "10", "2.1": "2.1-1" };
  for (const [from, to] of Object.entries(next)) assert.equal(nextRev(from), to, from);
});

test("sub-cent costs are kept", () => {
  assert.deepEqual([0.11, 42.5, 0.0125, 0.00004, 0].map(costText), ["0.11", "42.50", "0.0125", "0.00004", "0.00"]);
});

test("saving a sub-assembly includes edits to parts that exist only inside it", () => {
  // FAB-2001 is in the library only as part of SA-1000.
  let tree = insertInto(sampleDoc.tree, sampleDoc.tree.id, fromLibrary(sampleDoc.tree, master(sampleDoc.library, "SA-1000")));
  tree = mapAll(tree, (n) => (n.pn === "FAB-2001" ? { ...n, cost: 9 } : n));
  assert.equal(status(sampleDoc.library, findPn(tree, "SA-1000")), "changed");
  const doc = saveToLibrary({ ...sampleDoc, tree }, findPn(tree, "SA-1000"), null);
  assert.equal(findPn(master(doc.library, "SA-1000"), "FAB-2001").cost, 9);
  assert.equal(status(doc.library, findPn(doc.tree, "SA-1000")), "saved");
  assert.equal(master(doc.library, "SA-1000").rev, "B");
});

test("a part known only inside a library sub-assembly gets a new rev when saved on its own", () => {
  let tree = insertInto(sampleDoc.tree, sampleDoc.tree.id, fromLibrary(sampleDoc.tree, master(sampleDoc.library, "SA-1000")));
  tree = mapAll(tree, (n) => (n.pn === "FAB-2001" ? { ...n, cost: 9 } : n));
  const doc = { ...sampleDoc, tree }, node = findPn(tree, "FAB-2001");
  assert.deepEqual(savePlan(doc, node), [{ pn: "FAB-2001", from: "A", to: "B", uses: 1 }]);
  assert.deepEqual(libraryUsers(doc.library, ["FAB-2001"]), ["SA-1000"]);
  const saved = saveToLibrary(doc, node, doc.library[0].id);
  assert.equal(findPn(master(saved.library, "SA-1000"), "FAB-2001").rev, "B");
  assert.equal(master(saved.library, "SA-1000").rev, "A");
});

test("merging three of a sub-assembly brings three times its parts", () => {
  const three = updateNode(sampleDoc.tree, findPn(sampleDoc.tree, "SA-2030").id, (n) => ({ ...n, qty: 3 }));
  const merged = mergeAssemblies(three, findPn(three, "SA-2030").id, findPn(three, "SA-2010").id);
  assert.equal(findPn(merged, "FAB-1020").qty, 3);
  assert.equal(extCost(merged).toFixed(2), extCost(three).toFixed(2));
});

test("sample file: opens, rolls up weight, and round-trips", () => {
  const tree = bomFromJson(sampleFile());
  assert.equal(tree.children[0].children[0].children[0].pn, "HW-050");
  assert.ok(Math.abs(extWeight(tree) - 55.04) < 1e-9);
  const { exported_at, ...again } = bomToJson(tree);
  const { exported_at: _, ...file } = sampleFile();
  assert.deepEqual(again, file);
});

test("files that can't be used are refused with a reason", () => {
  const broken = (fn) => { const f = sampleFile(); fn(f); return () => bomFromJson(f); };
  assert.throws(broken((f) => { f.format = "x"; }), /isn't a Binwick file/);
  assert.throws(broken((f) => { f.format_version = 2; }), /newer version/);
  assert.throws(broken((f) => { f.items.push(f.items[0]); }), /defined twice/);
  assert.throws(broken((f) => { f.items.pop(); }), /not defined/);
  assert.throws(broken((f) => { f.items[1].lines[0].qty = 0; }), /above zero/);
  assert.throws(broken((f) => { f.items[2].lines[0].part_number = "FRM-001"; }), /contains itself/);
});

test("CSV: rev column, indented numbers, quoted text, true cost", () => {
  const lines = bomToCsv(sampleDoc.tree).split("\n");
  assert.equal(lines[0], "Level,Part Number,Rev,Description,Qty,Material/Finish,Vendor/Mfr,Unit Cost,Ext Cost,Notes");
  assert.match(lines[1], /^0,ENC-2000,A,"Rackmount Enclosure Assembly, 2U",1,/);
  assert.match(lines[3], /^2, {4}FAB-1001,A,/);
  assert.equal(extCost(sampleDoc.tree).toFixed(2), "221.28");
  assert.equal(find(sampleDoc.tree, "nope"), null);
});
