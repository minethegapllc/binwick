import { test as base, expect } from "@playwright/test";

// Every test gets a fresh browser profile, so it starts from the sample BOM.
export const test = base.extend({
  app: async ({ page }, use) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto("");
    await page.waitForSelector(".trow");
    await use(new Canvas(page));
    expect(errors).toEqual([]);
  },
});
export { expect };

class Canvas {
  constructor(page) { this.page = page; }

  // ---- what's on screen ----
  row(pn, k = 0) { return this.page.locator(".trow", { has: this.page.locator(".pn").getByText(pn, { exact: true }) }).nth(k); }
  lib(pn) { return this.page.locator(".litem", { hasText: `${pn} Rev` }); }
  card(pn) { return this.page.locator(".pcard", { hasText: `${pn} Rev` }); }
  field(label) { return this.page.getByRole("textbox", { name: label, exact: true }); }
  get dialog() { return this.page.getByRole("dialog"); }
  get menu() { return this.page.getByRole("menu"); }
  get toasts() { return this.page.locator(".toast-wrap"); }
  get total() { return this.page.locator(".total"); }

  // [level, number, qty] for every row
  rows() {
    return this.page.$$eval(".trow", (rows) => rows.map((r) => [
      (parseInt(r.style.paddingLeft, 10) - 8) / 17, r.querySelector(".pn").textContent, r.querySelector(".qty").textContent,
    ]));
  }
  async where(pn) { // [level, parent number, number on the row above]
    const rows = await this.rows();
    const i = rows.findIndex((r) => r[1] === pn);
    const parent = rows.slice(0, i).findLast((r) => r[0] === rows[i][0] - 1);
    return [rows[i][0], parent?.[1], rows[i - 1]?.[1]];
  }
  async qty(pn) { return (await this.rows()).filter((r) => r[1] === pn).map((r) => r[2]); }
  async revs(pn) {
    return this.page.$$eval(".trow", (rows, want) => rows
      .filter((r) => r.querySelector(".pn").textContent === want).map((r) => r.querySelector(".rev").textContent), pn);
  }
  // For each place pn is used, its contents as "depth number qty".
  async contents(pn) {
    const rows = await this.rows(), out = [];
    rows.forEach((r, i) => {
      if (r[1] !== pn) return;
      const inside = [];
      for (let j = i + 1; j < rows.length && rows[j][0] > r[0]; j++) inside.push(`${rows[j][0] - r[0]} ${rows[j][1]} ${rows[j][2]}`);
      out.push(inside);
    });
    return out;
  }

  // ---- doing things ----
  // Real mouse drag. fy is how far down the target row to let go; dx moves sideways.
  async drag(from, to, fy, dx = 0) {
    const { mouse } = this.page;
    const a = await from.boundingBox(), b = await to.boundingBox();
    const x = a.x + 120, y = a.y + a.height / 2;
    await mouse.move(x, y);
    await mouse.down();
    await mouse.move(x + 4, y + 3, { steps: 2 });
    const fromLibrary = await from.evaluate((el) => el.matches(".litem"));
    const tx = (fromLibrary ? b.x + 120 : x) + dx, ty = b.y + b.height * fy;
    await mouse.move(tx, ty, { steps: 8 });
    await mouse.move(tx, ty);
    await this.page.waitForTimeout(60);
    await mouse.up();
    await this.page.waitForTimeout(60);
  }
  async rightClick(target, item) {
    await target.click({ button: "right" });
    await this.menu.getByText(item).click();
  }
  async type(label, value) {
    await this.field(label).fill(value);
    await this.field(label).press("Enter");
  }
  key(k) { return this.page.keyboard.press(k); }
  async select(pn, k = 0) { await this.row(pn, k).click(); }
  toggleCategory(name) { return this.page.locator(".cat-head", { hasText: new RegExp(`^${name}`) }).click(); }
  toggleRow(pn) { return this.row(pn).locator(".twist").click(); }

  async saved() { await expect(this.page.locator(".save-state")).toHaveText("Saved in this browser"); }
  async reload() {
    await this.saved();
    await this.page.reload();
    await this.page.waitForSelector(".trow");
  }

  // Two copies of SA-1000: one inside SA-2010, one at the top level.
  async twoKits() {
    for (const c of ["Clinch", "Hardware", "Customer", "Subassemblies"]) await this.toggleCategory(c);
    await this.toggleRow("SA-2020");
    await this.toggleRow("SA-2030");
    await this.drag(this.lib("SA-1000"), this.row("SA-2010"), 0.5);
    await this.drag(this.lib("SA-1000"), this.row("SA-2020"), 0.8);
    await this.kitsMatch(3);
  }
  async kitsMatch(length) {
    const kits = await this.contents("SA-1000");
    expect(kits).toHaveLength(2);
    expect(kits[0]).toEqual(kits[1]);
    if (length !== undefined) expect(kits[0]).toHaveLength(length);
    return kits[0];
  }
}
