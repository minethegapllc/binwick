// Keeps one file (the SQLite database) in IndexedDB.
//
// write() replaces the whole file in a single transaction, so storage always
// holds either the old file or the new one. The connection is opened each time:
// the browser may drop an idle one, and that must not block later saves.
const STORE = "files";

async function use(name, mode, action) {
  const idb = await new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(STORE, mode, { durability: "strict" });
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error ?? new Error("The browser stopped the save"));
    });
  } finally {
    idb.close();
  }
}

// oldNames: where earlier versions of the app kept the file, newest first. They are
// read when there is nothing under `name` yet, and never changed.
export function createFileStore(name, oldNames = []) {
  const read = (from) => use(from, "readonly", (files) => files.get("database")); // Uint8Array or undefined
  return {
    async read() {
      let file = await read(name);
      if (file) return file;
      const existing = (await indexedDB.databases()).map((d) => d.name);
      for (const old of oldNames) {
        if (!file && existing.includes(old)) file = await read(old);
      }
      return file;
    },
    write: (bytes) => use(name, "readwrite", (files) => files.put(bytes, "database")),
  };
}
