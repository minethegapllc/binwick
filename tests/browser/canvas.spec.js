// Moving lines, right-click menus and combining, with real mouse and keys.
import { expect, test } from "./helpers.js";

test.describe("drag", () => {
  test("down and right puts a top-level part inside SA-2030", async ({ app }) => {
    await app.drag(app.row("HW-4010"), app.row("HW-5100"), 0.8, 17);
    expect(await app.where("HW-4010")).toEqual([2, "SA-2030", "HW-5100"]);
  });
  test("the same gap without moving sideways stays at level 1", async ({ app }) => {
    await app.drag(app.row("HW-4010"), app.row("HW-5100"), 0.8);
    expect(await app.where("HW-4010")).toEqual([1, "ENC-2000", "HW-5100"]);
  });
  test("sideways in place indents and outdents", async ({ app }) => {
    await app.drag(app.row("FAB-1030"), app.row("FAB-1030"), 0.5, 17);
    expect(await app.where("FAB-1030")).toEqual([2, "SA-2030", "HW-5100"]);
    await app.drag(app.row("FAB-1030"), app.row("FAB-1030"), 0.5, -17);
    expect(await app.where("FAB-1030")).toEqual([1, "ENC-2000", "HW-5100"]);
  });
  test("one assembly onto another asks, then nests", async ({ app }) => {
    await app.drag(app.row("SA-2030"), app.row("SA-2010"), 0.5);
    await app.page.getByText("Nest as sub-assembly").click();
    expect((await app.where("SA-2030"))[1]).toBe("SA-2010");
    expect((await app.where("HW-5100"))[0]).toBe(3);
  });
  test("one assembly onto another asks, then merges", async ({ app }) => {
    await app.drag(app.row("SA-2020"), app.row("SA-2010"), 0.5);
    await app.page.getByText("Merge & combine quantities").click();
    expect(await app.qty("SA-2020")).toEqual([]);
    expect(await app.qty("CLN-0440")).toEqual(["×18"]);
    expect((await app.where("FAB-1010"))[1]).toBe("SA-2010");
  });
  test("a library part lands in the assembly it is dropped in", async ({ app }) => {
    await app.drag(app.lib("CLN-0832"), app.row("FAB-1002"), 0.8);
    expect(await app.where("CLN-0832")).toEqual([2, "SA-2010", "FAB-1002"]);
  });
  test("the empty area below adds at the end of level 1", async ({ app }) => {
    await app.toggleRow("SA-2010");
    await app.drag(app.lib("CLN-0832"), app.page.locator(".tree-hint"), -1);
    expect((await app.rows()).at(-1).slice(0, 2)).toEqual([1, "CLN-0832"]);
  });
  test("the drop zone in the middle adds to the open assembly", async ({ app }) => {
    await app.select("SA-2030");
    await app.drag(app.lib("CLN-0832"), app.page.locator(".dropzone"), 0.5);
    expect((await app.where("CLN-0832"))[1]).toBe("SA-2030");
  });
});

test.describe("keyboard", () => {
  test("Tab and Shift+Tab round-trip; undo and redo", async ({ app }) => {
    const start = await app.rows();
    const level = async () => (await app.where("FAB-1030"))[0];
    await app.select("FAB-1030");
    await app.key("Tab"); expect(await level()).toBe(2);
    await app.key("Shift+Tab"); expect(await app.rows()).toEqual(start);
    await app.key("Control+z"); expect(await level()).toBe(2);
    await app.key("Control+z"); expect(await app.rows()).toEqual(start);
    await app.key("Control+y"); expect(await level()).toBe(2);
  });
  test("Tab under a part is refused with a reason", async ({ app }) => {
    const start = await app.rows();
    await app.select("HW-4010");
    await app.key("Tab");
    await expect(app.toasts).toContainText("is a part");
    expect(await app.rows()).toEqual(start);
  });
  test("Alt+Up reorders", async ({ app }) => {
    await app.select("HW-4010");
    await app.key("Alt+ArrowUp");
    expect(await app.where("HW-4010")).toEqual([1, "ENC-2000", "FAB-1030"]);
  });
  test("depth never passes level 5", async ({ app }) => {
    for (let i = 1; i <= 6; i++) {
      await app.page.getByText("New Sub-Assy").click();
      await app.select(`SA-NEW-${i}`);
      for (let k = 0; k < 7; k++) await app.key("Tab");
    }
    expect(Math.max(...(await app.rows()).map((r) => r[0]))).toBe(5);
  });
});

test.describe("editing", () => {
  test("a cost edit reaches every line, not the library; undo restores", async ({ app }) => {
    await expect(app.total).toHaveText("$221.28");
    await app.select("CLN-0440");
    await app.type("Unit Cost ($)", "1.11");
    await expect(app.total).toHaveText("$239.28");
    await expect(app.lib("CLN-0440")).toContainText("$0.11");
    await app.key("Control+z");
    await expect(app.total).toHaveText("$221.28");
  });
  test("sub-cent costs survive a click in and out; words are refused", async ({ app }) => {
    await app.select("HW-5100");
    await app.type("Unit Cost ($)", "0.0125");
    await app.field("Unit Cost ($)").click();
    await app.key("Enter");
    await expect(app.field("Unit Cost ($)")).toHaveText("0.0125");
    await app.type("Unit Cost ($)", "tbd");
    await expect(app.field("Unit Cost ($)")).toHaveText("0.0125");
    await expect(app.toasts).toContainText("must be a number");
  });
  test("a part number already in use is refused", async ({ app }) => {
    await app.select("HW-4010");
    await app.type("Part number", " cln-0440 ");
    await expect(app.field("Part number")).toHaveText("HW-4010");
    await expect(app.toasts).toContainText("already exists");
  });
  test("delete asks first; undo brings it back and leaves sections open", async ({ app }) => {
    const start = await app.rows();
    await app.select("SA-2010");
    await app.key("Delete");
    await app.dialog.getByRole("button", { name: "Delete" }).click();
    expect(await app.rows()).toHaveLength(start.length - 7);
    await app.toggleRow("SA-2030");
    await app.key("Control+z");
    expect(await app.rows()).toHaveLength(start.length - 5);
  });
});

test.describe("right-click", () => {
  test("Create sub-assy wraps the part, keeps cost, and is ready to name", async ({ app }) => {
    const start = await app.rows();
    await app.rightClick(app.row("HW-4010"), "Create sub-assy");
    expect(await app.where("HW-4010")).toEqual([2, "SA-NEW-1", "SA-NEW-1"]);
    expect([await app.qty("SA-NEW-1"), await app.qty("HW-4010")]).toEqual([["×4"], ["×1"]]);
    await expect(app.total).toHaveText("$221.28");
    await expect(app.field("Part number")).toBeFocused();
    await app.page.keyboard.type("SA-FOOT");
    await app.key("Enter");
    await app.drag(app.lib("CLN-0832"), app.row("SA-FOOT"), 0.5);
    expect((await app.where("CLN-0832"))[1]).toBe("SA-FOOT");
    await app.page.locator(".tree-body").focus();
    for (let i = 0; i < 3; i++) await app.key("Control+z");
    expect(await app.rows()).toEqual(start);
  });
  test("works on cards; assemblies aren't offered Create sub-assy", async ({ app }) => {
    await app.rightClick(app.card("LBL-7001"), "Create sub-assy");
    expect((await app.where("LBL-7001"))[1]).toBe("SA-NEW-1");
    await app.row("SA-2010").click({ button: "right" });
    await expect(app.menu).not.toContainText("Create sub-assy");
  });
  test("menu closes on Escape and on a click elsewhere", async ({ app }) => {
    await app.row("HW-4010").click({ button: "right" });
    await app.key("Escape");
    await expect(app.menu).toHaveCount(0);
    await app.row("HW-4010").click({ button: "right" });
    await app.page.mouse.click(700, 20);
    await expect(app.menu).toHaveCount(0);
  });
  test("Create sub-assy is refused at level 5", async ({ app }) => {
    for (let i = 1; i <= 4; i++) {
      await app.page.getByText("New Sub-Assy").click();
      await app.select(`SA-NEW-${i}`);
      for (let k = 1; k < i; k++) await app.key("Tab");
    }
    await app.drag(app.lib("CLN-0832"), app.row("SA-NEW-4"), 0.5);
    expect((await app.where("CLN-0832"))[0]).toBe(5);
    await app.rightClick(app.row("CLN-0832"), "Create sub-assy");
    await expect(app.toasts).toContainText("deeper");
    expect((await app.where("CLN-0832"))[0]).toBe(5);
  });
});

test.describe("combining", () => {
  test("a part dropped onto an assembly that has it adds to its quantity", async ({ app }) => {
    await app.drag(app.lib("CLN-0440"), app.row("SA-2010"), 0.5);
    expect(await app.qty("CLN-0440")).toEqual(["×13", "×6"]);
  });
  test("between rows at the top level combines too", async ({ app }) => {
    await app.drag(app.lib("HW-2230"), app.row("FAB-1030"), 0.8);
    expect(await app.qty("HW-2230")).toEqual(["×11"]);
    await expect(app.toasts).toContainText("now ×11");
  });
  test("moving a line in combines once and keeps the note", async ({ app }) => {
    await app.drag(app.lib("HW-2230"), app.row("FAB-1002"), 0.8);
    expect(await app.qty("HW-2230")).toEqual(["×1", "×10"]);
    await app.drag(app.row("HW-2230"), app.row("FAB-1030"), 0.8);
    expect(await app.qty("HW-2230")).toEqual(["×11"]);
    await expect(app.field("Notes")).toHaveText("Cover attach");
  });
  test("Shift+Tab into the top level combines and selects the survivor", async ({ app }) => {
    await app.drag(app.lib("HW-2230"), app.row("FAB-1002"), 0.8);
    await app.select("HW-2230");
    await app.key("Shift+Tab");
    expect(await app.qty("HW-2230")).toEqual(["×11"]);
    await expect(app.page.locator(".trow.sel .pn")).toHaveText("HW-2230");
  });
  test("the same part in different sub-assemblies stays separate", async ({ app }) => {
    await app.drag(app.lib("CLN-0440"), app.row("FAB-1020"), 0.8);
    expect(await app.qty("CLN-0440")).toEqual(["×12", "×6", "×1"]);
  });
  test("one drag of a sub-assembly makes one line; more drags add quantity", async ({ app }) => {
    await app.twoKits();
    expect(await app.qty("SA-1000")).toEqual(["×1", "×1"]);
    await app.drag(app.lib("SA-1000"), app.row("FAB-1030"), 0.2);
    expect(await app.qty("SA-1000")).toEqual(["×1", "×2"]);
    await app.drag(app.lib("SA-1000"), app.row("ENC-2000"), 0.5);
    expect(await app.qty("SA-1000")).toEqual(["×1", "×3"]);
    await app.drag(app.lib("SA-1000"), app.row("SA-1000", 1), 0.5);
    expect(await app.qty("SA-1000")).toEqual(["×1", "×4"]);
    await app.drag(app.row("SA-1000"), app.row("SA-1000", 1), 0.5);
    expect(await app.qty("SA-1000")).toEqual(["×5"]);
  });
});

test.describe("sub-assemblies used twice", () => {
  test("adding a part updates both, not the library; undo reverts both", async ({ app }) => {
    await app.twoKits();
    const start = await app.rows();
    await app.toggleCategory("Hardware");
    await app.drag(app.lib("HW-2420"), app.row("SA-1000", 1), 0.5);
    await app.kitsMatch(4);
    await expect(app.lib("SA-1000")).toContainText("3 parts");
    await expect(app.toasts).toContainText("Also updated SA-1000 in 1 other place");
    await app.key("Control+z");
    expect(await app.rows()).toEqual(start);
  });
  test("quantity, order, delete and moving out update both", async ({ app }) => {
    await app.twoKits();
    await app.select("SA-1000");
    await app.page.getByRole("button", { name: "One more HW-2220" }).click();
    expect((await app.kitsMatch(3))[1]).toBe("1 HW-2220 ×2");
    await app.select("HW-2220");
    await app.key("Alt+ArrowUp");
    expect((await app.kitsMatch(3))[0]).toBe("1 HW-2220 ×2");
    await app.select("FAB-2001");
    await app.key("Delete");
    await app.dialog.getByRole("button", { name: "Delete" }).click();
    await app.kitsMatch(2);
    await app.select("HW-2220");
    await app.key("Shift+Tab");
    await app.kitsMatch(1);
    expect((await app.contents("SA-2010"))[0]).toContain("1 HW-2220 ×2");
  });
  test("a new sub-assy inside one appears in both", async ({ app }) => {
    await app.twoKits();
    await app.rightClick(app.row("FAB-2001"), "Create sub-assy");
    expect((await app.kitsMatch()).slice(0, 2)).toEqual(["1 SA-NEW-1 ×1", "2 FAB-2001 ×1"]);
  });
  test("how many each place uses stays separate", async ({ app }) => {
    await app.twoKits();
    await app.select("SA-2010");
    await app.page.getByRole("button", { name: "One more SA-1000" }).click();
    expect(await app.qty("SA-1000")).toEqual(["×2", "×1"]);
  });
  test("it can't contain itself, and copies can't trade lines", async ({ app }) => {
    await app.twoKits();
    const start = await app.rows();
    await app.drag(app.lib("SA-1000"), app.row("FAB-2001"), 0.8);
    await expect(app.toasts).toContainText("can't contain itself");
    await app.drag(app.row("FAB-2001"), app.row("SA-1000", 1), 0.5);
    await expect(app.toasts).toContainText("already match");
    expect(await app.rows()).toEqual(start);
  });
  test("an edit that would push the other copy too deep is refused", async ({ app }) => {
    for (const c of ["Clinch", "Hardware", "Customer", "Subassemblies"]) await app.toggleCategory(c);
    for (const pn of ["SA-2020", "SA-2030"]) await app.toggleRow(pn);
    for (let i = 1; i <= 3; i++) {
      await app.page.getByText("New Sub-Assy").click();
      await app.select(`SA-NEW-${i}`);
      for (let k = 1; k < i; k++) await app.key("Tab");
    }
    await app.drag(app.lib("SA-1000"), app.row("SA-NEW-3"), 0.5);
    await app.drag(app.lib("SA-1000"), app.row("SA-2010"), 0.5);
    await app.kitsMatch(3);
    const start = await app.rows();
    await app.rightClick(app.row("FAB-2001"), "Create sub-assy");
    await expect(app.toasts).toContainText("Not allowed");
    expect(await app.rows()).toEqual(start);
  });
});

test("CSV export downloads", async ({ app }) => {
  const [download] = await Promise.all([app.page.waitForEvent("download"), app.page.getByText("Export CSV").click()]);
  expect(download.suggestedFilename()).toBe("ENC-2000_indented.csv");
});
test("print shows every level, or only the top", async ({ app }) => {
  await app.page.evaluate(() => { window.print = () => {}; });
  await app.page.getByText("Print", { exact: true }).click();
  await app.page.getByText("Top level only").click();
  await expect(app.page.locator(".pd-table tbody tr")).toHaveCount(8);
});

test("keys never reach the BOM behind a dialog", async ({ app }) => {
  const start = await app.rows();
  await app.select("FAB-1030");
  await app.key("Delete");
  for (let i = 0; i < 5; i++) {
    await app.key("Tab");
    await expect(app.dialog.locator(":focus")).toHaveCount(1);
  }
  await app.key("Escape");
  await expect(app.dialog).toHaveCount(0);
  expect(await app.rows()).toEqual(start);
});
test("quantity: type over it; anything but a whole number is refused", async ({ app }) => {
  const box = app.page.getByRole("textbox", { name: "Quantity of HW-4010" });
  await box.click();
  await app.page.keyboard.type("8");
  await app.key("Enter");
  expect(await app.qty("HW-4010")).toEqual(["×8"]);
  for (const bad of ["2.5", "0", ""]) {
    await box.fill(bad);
    await app.key("Enter");
    await expect(box).toHaveValue("8");
  }
  await expect(app.toasts).toContainText("whole number");
  await app.page.getByTitle("Undo (Ctrl+Z)").click();
  expect(await app.qty("HW-4010")).toEqual(["×4"]); // one edit, one undo
});
