# How Binwick works

```mermaid
flowchart TB
  subgraph Browser["Browser (static site, no server)"]
    UI["Canvas<br/>src/ui"] -->|edits| Doc["Document<br/>{ tree, library }"]
    Doc --> Domain["BOM rules<br/>src/domain"]
    Doc -->|after every edit| Auto["Autosave<br/>src/data/autosave.js"]
    Auto --> WS["Workspace<br/>src/data/workspace.js"]
    WS --> DB["SQLite in memory<br/>wa-sqlite"]
    DB -->|whole file, one step| IDB[("IndexedDB")]
    Doc -.-> Out["CSV and print<br/>src/io, src/ui/PrintDoc.jsx"]
  end
```

| Folder | Job |
| --- | --- |
| `src/ui` | React components. `useDocument.js` holds the document, undo and redo. |
| `src/domain` | Plain functions on the document: moving, combining, revs, library rules. No database, no screen. |
| `src/data` | Loading and saving. The only place with SQL. |
| `src/io` | CSV out, JSON in and out, backups. |

## One item, stored once

On screen, a sub-assembly used twice appears twice in the tree. In the database its
contents exist once per version:

```
part              one row per part number (unique, ignoring case and extra spaces)
definition        what a part number is: description, rev, cost, material, ...
                    bom_id empty  = the library's version
                    bom_id filled = that BOM's own version, kept only while it
                                    differs from the library's
definition_line   the contents of an assembly definition: which part, qty, notes
category          library categories
library_item      which parts are in the library, and where
bom               a BOM: its top-level part and notes
revision_snapshot reserved for revision history, not used yet
schema_version    which updates to these tables have run
```

- `definitions.js` turns the tree into definitions and rebuilds the tree from them.
- `syncShared` in `revisions.js` runs after every edit. If a sub-assembly's contents
  changed in one place, it gives every other place the same contents.
- **Save to Library** makes the library's version equal to the BOM's, so the BOM's
  own version is no longer stored.

## Saving

1. Each edit goes to the autosave queue. One save runs at a time, and edits made
   meanwhile are covered by one follow-up save of the newest document.
2. The workspace compares the document with what it last stored and writes only the
   differences, in one transaction.
3. The adapter then writes the whole database file to IndexedDB in one step. If that
   fails, storage still holds the previous save, the in-memory database goes back to
   match it, and the top bar shows *Not saved*. **Try again**, or the next edit,
   saves everything.

Only one tab can edit at a time (`navigator.locks`, in `main.jsx`), since two tabs
would overwrite each other.

Rewriting the file each time is cheap at this size and keeps failures simple.
wa-sqlite's own IndexedDB storage was tried and dropped: after one failed write it
refused all later ones. OPFS needs a worker, which this doesn't.

Binwick was first called BOM Forge, then BenchTree. Work stored under those names is
read when there is none under the new one, newest first, and old backup files still
open (`OLD_NAMES` and `OLD_FORMATS` in the code).

## Changing the tables

Add the next version to `migrations.js`. Never edit a version people already have.
Existing data is updated the next time the app opens, and data from a newer version
is refused rather than damaged.

## Before adding more than one BOM

The workspace opens the first BOM. Renaming or removing a library item currently
updates the library and the open BOM. With several BOMs it must also look after the
ones that aren't open.

## Tests

`tests/unit` runs the BOM rules and the real SQL in node's built-in SQLite, including
400 random edits that must come back exactly. `tests/browser` drives the built app in
Edge: dragging, menus, the library, reloads, a second tab and failed saves.
