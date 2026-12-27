// Work survives closing the page, and problems are never silent.
import { expect, test } from "./helpers.js";

test("edits, undo, library changes and categories survive a reload", async ({ app }) => {
  await app.twoKits();
  await app.select("SA-1000");
  await app.page.getByRole("button", { name: "One more HW-2220" }).click();
  await app.rightClick(app.row("SA-2020"), "Copy and create new");
  await app.page.keyboard.type("SA-2021");
  await app.key("Enter");
  await app.page.locator(".tree-body").focus();
  await app.key("Control+z");
  await app.key("Control+y");
  await app.page.getByTitle("Settings").click();
  await app.dialog.getByLabel("Category name").fill("Adhesives");
  await app.dialog.getByRole("button", { name: "Add" }).click();
  await app.dialog.getByRole("button", { name: "Done" }).click();
  await app.page.getByTitle("Expand all").click();
  const rows = await app.rows(), total = await app.total.textContent();

  await app.reload();
  expect(await app.rows()).toEqual(rows);
  await expect(app.total).toHaveText(total);
  expect(await app.revs("SA-1000")).toEqual(["A*", "A*"]);
  await expect(app.page.locator(".cat-head", { hasText: "Adhesives" })).toBeVisible();

  // Still one shared sub-assembly after the reload, not two copies.
  await app.select("SA-1000", 1);
  await app.page.getByRole("button", { name: "One more FAB-2001" }).click();
  expect((await app.kitsMatch(3))[0]).toBe("1 FAB-2001 ×2");
});

test("saving to the library survives a reload", async ({ app }) => {
  await app.select("HW-2230");
  await app.type("Unit Cost ($)", "0.0925");
  await app.page.getByRole("button", { name: "Save to Library" }).click();
  await app.dialog.getByRole("button", { name: "Update library and BOM" }).click();
  await app.reload();
  await expect(app.lib("HW-2230")).toContainText("Rev B");
  expect(await app.revs("HW-2230")).toEqual(["B"]);
  await app.select("HW-2230");
  await expect(app.field("Unit Cost ($)")).toHaveText("0.0925");
});

// Copy what is saved now to where an earlier version of the app kept it.
const saveAs = (app, name) => app.page.evaluate(async (to) => {
  const done = (req) => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
  const now = await done(indexedDB.open("binwick"));
  const file = await done(now.transaction("files").objectStore("files").get("database"));
  now.close();
  const req = indexedDB.open(to, 1);
  req.onupgradeneeded = () => req.result.createObjectStore("files");
  const old = await done(req);
  await done(old.transaction("files", "readwrite").objectStore("files").put(file, "database"));
  old.close();
}, name);
const forgetNew = (app) => app.page.evaluate(() => new Promise((ok, no) => {
  const req = indexedDB.deleteDatabase("binwick");
  req.onsuccess = ok; req.onerror = no; req.onblocked = no;
}));

for (const names of [["bom-forge"], ["benchtree"], ["bom-forge", "benchtree"]]) {
  test(`work saved as ${names.join(", then ")} is still there, newest first, and saves from then on`, async ({ app }) => {
    const more = () => app.page.getByRole("button", { name: "One more HW-4010" }).click();
    let qty = 4;
    for (const name of names) {
      await more();
      qty += 1;
      await app.saved();
      await saveAs(app, name);
    }
    await forgetNew(app);
    await app.reload();
    expect(await app.qty("HW-4010")).toEqual([`×${qty}`]);
    await more();
    await app.reload();
    expect(await app.qty("HW-4010")).toEqual([`×${qty + 1}`]);
  });
}

test("fast edits all reach storage", async ({ app }) => {
  await app.select("HW-2230");
  for (let i = 0; i < 25; i++) await app.key(i % 2 ? "Alt+ArrowUp" : "Alt+ArrowDown");
  await app.select("ENC-2000");
  for (let i = 0; i < 20; i++) await app.page.getByRole("button", { name: "One more HW-4010" }).click();
  const rows = await app.rows();
  await app.reload();
  expect(await app.rows()).toEqual(rows);
  expect(await app.qty("HW-4010")).toEqual(["×24"]);
});

test("closing the page while typing: warns, and the text is kept", async ({ app }) => {
  await app.select("HW-4010");
  await app.field("Notes").click();
  await app.key("Control+a");
  await app.page.keyboard.type("Torque 8");
  const [warning] = await Promise.all([
    app.page.waitForEvent("dialog"),
    app.page.evaluate(() => { setTimeout(() => location.reload()); }),
  ]);
  expect(warning.type()).toBe("beforeunload");
  await warning.dismiss();
  await app.reload();
  await app.select("HW-4010");
  await expect(app.field("Notes")).toHaveText("Torque 8");
});

test("a second tab is told to use the first; it works once the first closes", async ({ app, context }) => {
  const second = await context.newPage();
  await second.goto("");
  await expect(second.getByRole("heading")).toHaveText("Already open in another tab", { timeout: 5000 });
  await app.page.close();
  await second.reload();
  await expect(second.locator(".trow").first()).toBeVisible();
});

test.describe("when the browser can't store data", () => {
  test("the app says so, and Try again works once it can", async ({ page }) => {
    await page.addInitScript(() => {
      const { put } = IDBObjectStore.prototype;
      IDBObjectStore.prototype.put = function (...args) {
        const request = put.apply(this, args);
        if (window.failSaves) this.transaction.abort(); // what a full disk does
        return request;
      };
    });
    await page.goto("");
    await page.waitForSelector(".trow");
    await page.evaluate(() => { window.failSaves = true; });
    await page.locator(".trow", { hasText: "HW-4010" }).click();
    await page.getByRole("textbox", { name: "Notes" }).fill("Kept");
    await page.keyboard.press("Enter");
    await expect(page.locator(".save-state")).toContainText("Not saved");
    await page.locator(".trow", { hasText: "SA-2030" }).click();
    await page.getByRole("button", { name: "One more HW-5100" }).click(); // keep working while it fails
    const qty = await page.locator(".trow", { hasText: "HW-5100" }).locator(".qty").textContent();
    await expect(page.locator(".save-state")).toContainText("Not saved");
    await page.evaluate(() => { window.failSaves = false; });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.locator(".save-state")).toHaveText("Saved in this browser");
    await page.reload();
    await page.locator(".trow", { hasText: "HW-4010" }).click();
    await expect(page.getByRole("textbox", { name: "Notes" })).toHaveText("Kept");
    await expect(page.locator(".trow", { hasText: "HW-5100" }).locator(".qty")).toHaveText(qty);
  });
});
