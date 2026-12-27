// A backup: the BOM and the whole library in one JSON file.
import { eachNode, partCount } from "../domain/bomTree.js";
import { buildNode } from "../domain/definitions.js";
import { dedupKey } from "../domain/dedup.js";
import { libraryItems } from "../domain/revisions.js";
import { bomFromJson, bomToJson, itemsFromJson, itemsToJson } from "./json.js";

const FORMAT = "binwick/backup";
const OLD_FORMATS = ["benchtree/backup", "bom-forge/backup"]; // the app's earlier names; those files still open
const FORMAT_VERSION = 1;

export function backupToJson({ tree, library }) {
  return {
    format: FORMAT,
    format_version: FORMAT_VERSION,
    saved_at: new Date().toISOString(),
    bom: bomToJson(tree),
    library: {
      categories: library.map((c) => ({
        id: c.id,
        name: c.name,
        items: c.items.map((it) => ({ part_number: it.pn, notes: it.notes || "" })),
      })),
      items: itemsToJson(libraryItems(library)),
    },
  };
}

function parse(text) {
  const file = JSON.parse(text);
  if (![FORMAT, ...OLD_FORMATS].includes(file?.format)) throw new Error("This isn't a Binwick backup.");
  if (file.format_version > FORMAT_VERSION) throw new Error("This backup was made by a newer version of Binwick.");
  const tree = bomFromJson(file.bom);

  const defs = itemsFromJson(file.library.items);
  eachNode(tree, (n) => {
    const known = defs.get(dedupKey(n.pn));
    if (known && known.kind !== n.type) throw new Error(`${n.pn} is a part in one place and an assembly in another.`);
  });
  const ids = file.library.categories.map((c) => c.id);
  const idsUsable = ids.every((id) => typeof id === "string") && new Set(ids).size === ids.length;
  const listed = new Set();
  const library = file.library.categories.map((c, i) => ({
    id: idsUsable ? c.id : `cat-${i + 1}`,
    name: String(c.name),
    items: c.items.map((it) => {
      const key = dedupKey(it.part_number);
      if (listed.has(key)) throw new Error(`${it.part_number} is in the library twice.`);
      listed.add(key);
      return buildNode(key, (k) => defs.get(k), { notes: String(it.notes ?? "") });
    }),
  }));
  if (!library.length) throw new Error("The backup has no library categories.");
  return { doc: { tree, library }, savedAt: new Date(file.saved_at) };
}

// File text -> { doc, savedAt }. Everything is checked before anything is replaced;
// throws a readable error if the file can't be used.
export function readBackup(text) {
  try {
    return parse(text);
  } catch (err) {
    if (err instanceof SyntaxError) throw new Error("This isn't a Binwick backup.");
    if (err instanceof TypeError) throw new Error("This backup is damaged. Parts of it are missing.");
    throw err;
  }
}

// What the "replace?" question shows about a document.
export function summarize({ tree, library }) {
  return { pn: tree.pn, desc: tree.desc, parts: partCount(tree), libraryItems: libraryItems(library).length };
}
