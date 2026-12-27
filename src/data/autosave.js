// Saves one at a time, always ending on the newest document. Edits made while a
// save is running are covered by a single follow-up save.
//   onStatus("saving" | "saved" | "error", err?)
export function createAutosave(save, onStatus) {
  let pending = null, running = false;

  async function run() {
    running = true;
    onStatus("saving");
    while (pending) {
      const doc = pending;
      pending = null;
      try {
        await save(doc);
      } catch (err) {
        if (pending) continue; // a newer document is waiting; try that one
        pending = doc;         // keep it for retry()
        running = false;
        onStatus("error", err);
        return;
      }
    }
    running = false;
    onStatus("saved");
  }

  return {
    queue(doc) { pending = doc; if (!running) run(); },
    isSaved: () => !pending && !running,
    retry() { if (pending && !running) run(); },
  };
}
