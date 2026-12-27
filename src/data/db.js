// Opens a database and brings its tables up to date.
//
// Everything above an adapter uses the same small async interface:
//   run(sql, params)  -> void
//   all(sql, params)  -> row[]
//   exec(script)      -> void   (several statements, no parameters)
//   tx(fn)            -> fn()'s result, all or nothing
// Changes must go through tx(): the browser adapter only stores those. Adapters
// open their connections with foreign keys on.
//
// Migrations are passed in because the browser and node load schema.sql
// differently. To change the tables later, add the next version to migrations.js;
// never edit a version that people already have.
export async function openDatabase(db, migrations) {
  const [exists] = await db.all("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_version'");
  const [row] = exists ? await db.all("SELECT MAX(version) AS v FROM schema_version") : [];
  const current = row?.v ?? 0;
  const latest = migrations.at(-1).version;
  if (current > latest) throw new Error("This data was saved by a newer version of Binwick.");
  for (const m of migrations.filter((x) => x.version > current)) {
    await db.tx(async () => {
      await db.exec(m.sql);
      await db.run("INSERT INTO schema_version (version) VALUES (?)", [m.version]);
    });
  }
  return db;
}
