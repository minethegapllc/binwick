// Start-up: open the database, load what was saved, show the canvas.
import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/ibm-plex-sans/wght.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "./ui/app.css";
import { createBrowserAdapter } from "./data/adapters/browserAdapter.js";
import { createAutosave } from "./data/autosave.js";
import { openDatabase } from "./data/db.js";
import { buildMigrations } from "./data/migrations.js";
import schemaSql from "./data/schema.sql?raw";
import { createWorkspace } from "./data/workspace.js";
import { sampleDoc } from "./sampleData.js";
import { App } from "./ui/App.jsx";

const NAME = "binwick";
const OLD_NAMES = ["benchtree", "bom-forge"]; // the app's earlier names, newest first; work saved under them still opens

// Only one tab may edit at a time; two would overwrite each other's saves. The
// lock is held until this tab closes. The wait covers a reload, when the old page
// may not have let go yet.
function claimEditing() {
  return new Promise((resolve) => {
    navigator.locks
      .request(`${NAME}-editor`, { signal: AbortSignal.timeout(2000) }, () => {
        resolve(true);
        return new Promise(() => {});
      })
      .catch(() => resolve(false));
  });
}

function Root({ initialDoc, workspace }) {
  const [saveState, setSaveState] = useState({ status: "saved" });
  const autosave = useMemo(() => createAutosave(workspace.save, (status, err) => {
    if (err) console.error(err);
    setSaveState({ status, message: err?.message });
  }), [workspace]);

  // Before the page closes: finish any field being typed in, then warn if something
  // isn't saved yet or a form is still open.
  useEffect(() => {
    const onClose = (e) => {
      const form = document.querySelector("[role=dialog] form");
      if (!form) document.activeElement?.blur();
      if (form || !autosave.isSaved()) e.preventDefault();
    };
    window.addEventListener("beforeunload", onClose);
    return () => window.removeEventListener("beforeunload", onClose);
  }, [autosave]);

  return <App initialDoc={initialDoc} onChange={autosave.queue} saveState={saveState} onRetrySave={autosave.retry} />;
}

function Message({ title, children }) {
  return <div className="boot"><h1>{title}</h1><p>{children}</p></div>;
}

const root = createRoot(document.getElementById("root"));

async function start() {
  if (!(await claimEditing())) {
    root.render(<Message title="Already open in another tab">Close the other tab, then reload this one.</Message>);
    return;
  }
  const db = await openDatabase(await createBrowserAdapter(NAME, OLD_NAMES), buildMigrations(schemaSql));
  const workspace = createWorkspace(db);
  let doc = await workspace.load();
  if (!doc) {
    await workspace.save(sampleDoc);
    doc = await workspace.load();
  }
  // Ask the browser not to clear this data when disk space runs low.
  navigator.storage?.persist?.();
  root.render(<Root initialDoc={doc} workspace={workspace} />);
}

start().catch((err) => {
  console.error(err);
  root.render(<Message title="Couldn't open your saved data">{err.message}</Message>);
});
