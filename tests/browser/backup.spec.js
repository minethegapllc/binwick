// Saving everything to a file and opening it again.
import { readFile } from "node:fs/promises";
import { expect, test } from "./helpers.js";

const saveBackup = async (app) => {
  const [download] = await Promise.all([
    app.page.waitForEvent("download"), app.page.getByRole("button", { name: "Save backup" }).click(),
  ]);
  return download;
};
const open = (app, file) => app.page.getByLabel("Backup file").setInputFiles(file);

test("save a backup, open it in another browser: BOM and library come back", async ({ app, browser, baseURL }) => {
  await app.twoKits();
  await app.select("SA-1000");
  await app.page.getByRole("button", { name: "One more HW-2220" }).click();
  await app.rightClick(app.lib("CLN-0440F").or(app.lib("SA-1100")).first(), "Edit");
  await app.dialog.getByLabel("Description").fill("Edited in library");
  await app.dialog.getByRole("button", { name: /Save as rev/ }).click();
  await app.page.getByTitle("Expand all").click();
  const rows = await app.rows(), total = await app.total.textContent();
  const download = await saveBackup(app);
  expect(download.suggestedFilename()).toMatch(/^ENC-2000_backup_\d{4}-\d\d-\d\d\.json$/);
  const buffer = await readFile(await download.path());

  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("");
  await page.waitForSelector(".trow");
  const other = new app.constructor(page);
  const start = await other.rows();
  await open(other, { name: "b.json", mimeType: "application/json", buffer });
  await expect(other.dialog).toContainText("Replace your BOM and library");
  await other.dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await other.rows()).toEqual(start);

  await open(other, { name: "b.json", mimeType: "application/json", buffer }); // same file again
  await other.dialog.getByRole("button", { name: "Replace with backup" }).click();
  expect(await other.rows()).toEqual(rows);
  await other.page.getByTitle("Undo (Ctrl+Z)").click();
  expect(await other.rows()).toEqual(start);
  await other.page.getByTitle("Redo (Ctrl+Y)").click();

  await other.reload();
  expect(await other.rows()).toEqual(rows);
  await expect(other.total).toHaveText(total);
  expect(await other.revs("SA-1000")).toEqual(["A*", "A*"]);
  await other.page.getByLabel("Search the library").fill("Edited in library");
  await expect(other.page.locator(".litem")).toHaveCount(1);
  await context.close();
});

test("a file that isn't a backup is refused and nothing changes", async ({ app }) => {
  const start = await app.rows();
  await open(app, { name: "parts.csv", mimeType: "text/csv", buffer: Buffer.from("Level,Part Number") });
  await expect(app.dialog).toContainText("Couldn't open parts.csv");
  await expect(app.dialog).toContainText("Nothing was changed");
  await app.dialog.getByRole("button", { name: "OK" }).click();
  expect(await app.rows()).toEqual(start);
});
