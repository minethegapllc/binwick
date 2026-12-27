// The ordered list of schema versions. Takes the version 1 SQL as text because
// Vite and node read files differently.
export const buildMigrations = (schemaSql) => [
  { version: 1, sql: schemaSql },
];
