-- Binwick database, version 1. Same SQL in the browser and in the tests.
--
-- The rule behind every table: one part number is one item, and an item's
-- contents are stored once, however many places use it.

CREATE TABLE schema_version (
  version     INTEGER PRIMARY KEY,
  applied_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One row per part number, ever. part_key is the number trimmed and lower-cased,
-- so "PN-100" and " pn-100 " can't both exist. BOM lines point here.
CREATE TABLE part (
  id        INTEGER PRIMARY KEY,
  part_key  TEXT NOT NULL UNIQUE
);

CREATE TABLE bom (
  id            INTEGER PRIMARY KEY,
  root_part_id  INTEGER NOT NULL REFERENCES part(id),
  notes         TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- What an item is. bom_id NULL is the library's saved version. A row with a
-- bom_id is that BOM's own version, kept only while it differs from the library
-- (the items marked * in the canvas, and items not in the library yet).
CREATE TABLE definition (
  id           INTEGER PRIMARY KEY,
  part_id      INTEGER NOT NULL REFERENCES part(id),
  bom_id       INTEGER REFERENCES bom(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('part', 'assembly')),
  part_number  TEXT NOT NULL,                 -- as typed, for display
  description  TEXT NOT NULL DEFAULT '',
  rev          TEXT NOT NULL DEFAULT 'A',
  material     TEXT NOT NULL DEFAULT '',
  vendor       TEXT NOT NULL DEFAULT '',
  unit_cost    REAL NOT NULL DEFAULT 0,       -- parts only; assemblies roll up
  -- Stored and exported, not editable in the canvas yet:
  uom          TEXT NOT NULL DEFAULT 'EA',
  unit_weight  REAL,
  profile      TEXT,
  thickness    REAL,
  finish       TEXT,
  custom_json  TEXT NOT NULL DEFAULT '{}',
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX ux_definition_library ON definition (part_id) WHERE bom_id IS NULL;
CREATE UNIQUE INDEX ux_definition_bom ON definition (part_id, bom_id) WHERE bom_id IS NOT NULL;

-- A sub-assembly's contents. They belong to its definition, not to each place it
-- is used, so changing them once changes them everywhere.
CREATE TABLE definition_line (
  definition_id  INTEGER NOT NULL REFERENCES definition(id) ON DELETE CASCADE,
  position       INTEGER NOT NULL,
  part_id        INTEGER NOT NULL REFERENCES part(id),
  qty            REAL NOT NULL CHECK (qty > 0),
  notes          TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (definition_id, position)
) WITHOUT ROWID;
CREATE INDEX ix_definition_line_part ON definition_line (part_id);

-- How the library panel is organized.
CREATE TABLE category (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  position  INTEGER NOT NULL
);
CREATE TABLE library_item (
  part_id       INTEGER PRIMARY KEY REFERENCES part(id),
  category_id   TEXT NOT NULL REFERENCES category(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  default_note  TEXT NOT NULL DEFAULT ''      -- copied to new lines
);

-- Reserved for v1.1: a frozen JSON copy of a BOM at a revision.
CREATE TABLE revision_snapshot (
  id          INTEGER PRIMARY KEY,
  bom_id      INTEGER NOT NULL REFERENCES bom(id) ON DELETE CASCADE,
  revision    TEXT NOT NULL,
  snapshot    TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
