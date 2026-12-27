// SQLite in the browser. The database runs in memory, and its whole file is
// written to IndexedDB after every transaction.
//
// wa-sqlite's own IndexedDB storage isn't used: after one failed write it refuses
// all later ones, and a write that fails partway can mix old and new pages. A BOM
// database is small enough that rewriting it each time is simpler and safer. OPFS
// isn't used because its synchronous files only work inside a worker.
import * as SQLite from "wa-sqlite";
import SQLiteESMFactory from "wa-sqlite/dist/wa-sqlite.mjs";
import wasmUrl from "wa-sqlite/dist/wa-sqlite.wasm?url";
import { MemoryVFS } from "wa-sqlite/src/examples/MemoryVFS.js";
import { createFileStore } from "../fileStore.js";

const FILE = "binwick.sqlite";

export async function createBrowserAdapter(name, oldNames) {
  const store = createFileStore(name, oldNames);
  const sqlite3 = SQLite.Factory(await SQLiteESMFactory({ locateFile: () => wasmUrl }));
  const vfs = new MemoryVFS();
  sqlite3.vfs_register(vfs, true);

  let stored = (await store.read()) ?? new Uint8Array(); // what IndexedDB holds
  let db;

  async function open(bytes) {
    vfs.mapNameToFile.set(FILE, { name: FILE, flags: 0, size: bytes.length, data: bytes.slice().buffer });
    db = await sqlite3.open_v2(FILE);
    await sqlite3.exec(db, "PRAGMA foreign_keys = ON");
  }
  await open(stored);

  async function persist() {
    const file = vfs.mapNameToFile.get(FILE);
    const bytes = new Uint8Array(file.data, 0, file.size).slice();
    try {
      await store.write(bytes);
      stored = bytes;
    } catch (err) {
      // Go back to what is stored, so memory and storage never disagree.
      await sqlite3.close(db);
      await open(stored);
      throw err;
    }
  }

  async function all(sql, params = []) {
    const rows = [];
    for await (const stmt of sqlite3.statements(db, sql)) {
      sqlite3.bind_collection(stmt, params);
      const columns = sqlite3.column_names(stmt);
      while ((await sqlite3.step(stmt)) === SQLite.SQLITE_ROW) {
        const values = sqlite3.row(stmt);
        rows.push(Object.fromEntries(columns.map((c, i) => [c, values[i]])));
      }
    }
    return rows;
  }

  return {
    all,
    async run(sql, params) { await all(sql, params); },
    async exec(script) { await sqlite3.exec(db, script); },
    async tx(fn) {
      await sqlite3.exec(db, "BEGIN IMMEDIATE");
      let result;
      try {
        result = await fn();
        await sqlite3.exec(db, "COMMIT");
      } catch (err) {
        // SQLite may already have rolled back; the first error is the useful one.
        await sqlite3.exec(db, "ROLLBACK").catch(() => {});
        throw err;
      }
      await persist();
      return result;
    },
  };
}
