// SQLite in node, for tests. Uses node's built-in SQLite, so there is nothing to
// compile. Same interface as the browser adapter; not part of the web build.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

export const schemaSql = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");

export function createNodeAdapter(filename = ":memory:") {
  const db = new DatabaseSync(filename); // foreign keys are on by default
  return {
    async all(sql, params = []) { return db.prepare(sql).all(...params); },
    async run(sql, params = []) { db.prepare(sql).run(...params); },
    async exec(script) { db.exec(script); },
    async tx(fn) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = await fn();
        db.exec("COMMIT");
        return result;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    close() { db.close(); },
  };
}
