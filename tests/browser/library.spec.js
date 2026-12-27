// Library editing, revs, the save warning, and copies.
import { expect, test } from "./helpers.js";

test("Edit a part: library, its use in other items, every BOM line, and rev", async ({ app }) => {
  await app.twoKits();
  await app.toggleCategory("Hardware");
  await app.rightClick(app.lib("HW-2220"), "Edit");
  const save = app.dialog.getByRole("button", { name: /Save as rev/ });
  await expect(save).toBeDisabled();
  await app.dialog.getByLabel("Unit cost ($)").fill("1.07");
  await app.dialog.getByLabel("Description").fill("Pan Head Screw, long");
  await save.click();
  await expect(app.lib("HW-2220")).toContainText(/Rev B.*long.*1\.07/);
  await app.toggleRow("SA-2030");
  expect(await app.revs("HW-2220")).toEqual(["B", "B", "B"]);
  await app.select("HW-2220", 2);
  await expect(app.field("Description")).toHaveText("Pan Head Screw, long");
  await app.key("Control+z");
  expect(await app.revs("HW-2220")).toEqual(["A", "A", "A"]);
});

test("Edit a sub-assembly's contents: both places update", async ({ app }) => {
  await app.twoKits();
  await app.rightClick(app.lib("SA-1000"), "Edit");
  await app.dialog.getByLabel("Quantity of FAB-2001").fill("2");
  await app.dialog.getByTitle("Remove CLN-0632").click();
  await app.dialog.getByPlaceholder("Add a library item").fill("hw-2420");
  await app.dialog.getByRole("button", { name: "Add" }).click();
  await app.dialog.getByRole("button", { name: /Save as rev/ }).click();
  expect(await app.kitsMatch()).toEqual(["1 FAB-2001 ×2", "1 HW-2220 ×1", "1 HW-2420 ×1"]);
  expect(await app.revs("SA-1000")).toEqual(["B", "B"]);
});

test("Edit: renaming carries through; duplicates and loops are refused", async ({ app }) => {
  await app.twoKits();
  await app.rightClick(app.lib("SA-1000"), "Edit");
  const number = app.dialog.getByLabel("Part number"), save = app.dialog.getByRole("button", { name: /Save as rev/ });
  const alert = app.dialog.getByRole("alert");
  await number.fill("SA-1100");
  await save.click();
  await expect(alert).toContainText("already exists");
  await app.dialog.getByPlaceholder("Add a library item").fill("SA-1000");
  await app.dialog.getByRole("button", { name: "Add" }).click();
  await expect(alert).toContainText("contain itself");
  await number.fill("SA-1005");
  await save.click();
  expect(await app.qty("SA-1005")).toEqual(["×1", "×1"]);
  expect(await app.qty("SA-1000")).toEqual([]);
});

test("Edit that conflicts with this BOM's own changes is refused, not a crash", async ({ app }) => {
  await app.twoKits();
  await app.drag(app.lib("SA-1100"), app.row("SA-1000"), 0.5);
  const start = await app.rows();
  await app.rightClick(app.lib("SA-1100"), "Edit");
  await app.dialog.getByPlaceholder("Add a library item").fill("SA-1000");
  await app.dialog.getByRole("button", { name: "Add" }).click();
  await app.dialog.getByRole("button", { name: /Save as rev/ }).click();
  await expect(app.dialog.getByRole("alert")).toContainText("isn't allowed");
  expect(await app.rows()).toEqual(start);
});

test("Save to Library warns; Cancel changes nothing; confirming bumps revs everywhere", async ({ app }) => {
  await app.twoKits();
  await app.toggleCategory("Hardware");
  await app.select("SA-1000");
  const open = app.page.getByRole("button", { name: "Save to Library" });
  await expect(open).toBeDisabled();
  await app.page.getByRole("button", { name: "One more HW-2220" }).click();
  expect(await app.revs("SA-1000")).toEqual(["A*", "A*"]);
  await app.select("HW-2220");
  await app.type("Unit Cost ($)", "0.50");
  await app.select("SA-1000");

  await open.click();
  await expect(app.dialog).toContainText("every place it is used in this BOM");
  await expect(app.dialog.getByRole("row", { name: "SA-1000" })).toContainText("A → B2 places");
  await expect(app.dialog.getByRole("row", { name: "HW-2220" })).toContainText("A → B3 places");
  await app.dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await app.revs("SA-1000")).toEqual(["A*", "A*"]);
  await expect(app.lib("SA-1000")).toContainText("Rev A");

  await open.click();
  await app.dialog.getByRole("button", { name: "Update library and BOM" }).click();
  expect(await app.revs("SA-1000")).toEqual(["B", "B"]);
  expect(await app.revs("HW-2220")).toEqual(["B", "B"]);
  await expect(app.lib("SA-1000")).toContainText("Rev B");
  await expect(app.lib("HW-2220")).toContainText(/Rev B.*0\.50/);
  await app.page.getByTitle("Undo (Ctrl+Z)").click();
  expect(await app.revs("SA-1000")).toEqual(["A*", "A*"]);
});

test("a new item goes to a sensible category at its own rev", async ({ app }) => {
  await app.select("FAB-1002");
  await app.type("Rev", "C");
  await app.page.getByRole("button", { name: "Save to Library" }).click();
  await expect(app.dialog.getByLabel("Category")).toHaveValue("cat-fab");
  await app.dialog.getByRole("button", { name: "Add to library" }).click();
  await expect(app.page.locator(".libbar")).toContainText("Matches library rev C");
  await app.toggleCategory("Fabricated");
  await expect(app.lib("FAB-1002")).toContainText("Rev C");
});

test("dragging from the library uses this BOM's unsaved version", async ({ app }) => {
  await app.twoKits();
  await app.select("SA-1000");
  await app.page.getByRole("button", { name: "One more HW-2220" }).click();
  await app.drag(app.lib("SA-1000"), app.row("FAB-1030"), 0.2);
  expect((await app.kitsMatch())[1]).toBe("1 HW-2220 ×2");
  expect(await app.revs("SA-1000")).toEqual(["A*", "A*"]);
});

test("Copy and create new, in the BOM: the original isn't touched", async ({ app }) => {
  await app.rightClick(app.row("HW-4010"), "Copy and create new HW-4010");
  expect(await app.where("HW-4010-COPY")).toEqual([1, "ENC-2000", "HW-4010"]);
  await expect(app.field("Part number")).toBeFocused();
  await app.page.keyboard.type("HW-4011");
  await app.key("Enter");
  expect([await app.qty("HW-4011"), await app.qty("HW-4010")]).toEqual([["×1"], ["×4"]]);

  await app.rightClick(app.row("SA-2020"), "Copy and create new");
  const [original] = await app.contents("SA-2020");
  expect(await app.contents("SA-2020-COPY")).toEqual([original]);
  await app.page.getByRole("button", { name: "One more CUS-9001" }).click();
  expect(await app.contents("SA-2020")).toEqual([original]);
  expect(await app.contents("SA-2020-COPY")).not.toEqual([original]);
});

test("Copy and create new, in the library: appears beside the original", async ({ app }) => {
  await app.rightClick(app.lib("HW-2210"), "Copy and create new HW-2210");
  await app.page.keyboard.type("HW-2211");
  await app.dialog.getByRole("button", { name: "Create" }).click();
  const numbers = await app.page.$$eval(".litem .li-pn", (els) => els.map((e) => e.firstChild.textContent.trim()));
  expect(numbers[numbers.indexOf("HW-2210") + 1]).toBe("HW-2211");
});

test("editing a part that exists only inside a library sub-assembly can be saved with it", async ({ app }) => {
  await app.twoKits();
  await app.select("FAB-2001");
  await app.type("Unit Cost ($)", "9.00");
  expect(await app.revs("SA-1000")).toEqual(["A*", "A*"]);
  await app.select("SA-1000");
  await app.page.getByRole("button", { name: "Save to Library" }).click();
  await app.dialog.getByRole("button", { name: "Update library and BOM" }).click();
  expect(await app.revs("SA-1000")).toEqual(["B", "B"]);
  await app.reload();
  expect(await app.revs("SA-1000")).toEqual(["B", "B"]);
  await app.toggleCategory("Subassemblies");
  await expect(app.lib("SA-1000")).toContainText("Rev B");
});

test("editing one field in the library leaves a very small cost alone", async ({ app }) => {
  await app.select("HW-2230");
  await app.type("Unit Cost ($)", "0.00001234");
  await app.page.getByRole("button", { name: "Save to Library" }).click();
  await app.dialog.getByRole("button", { name: "Update library and BOM" }).click();
  await app.rightClick(app.lib("HW-2230"), "Edit");
  const save = app.dialog.getByRole("button", { name: /Save as rev/ });
  await expect(save).toBeDisabled();
  await app.dialog.getByLabel("Description").fill("Screw");
  await save.click();
  expect(await app.revs("HW-2230")).toEqual(["C"]);
});
