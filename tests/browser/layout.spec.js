// The page fits its window, from a phone to a large monitor.
import { expect, test } from "./helpers.js";

const SIZES = [
  [360, 740], [640, 800], [641, 800], [720, 900], [721, 900], [768, 1024], [1024, 768],
  [1200, 800], [1201, 800], [1300, 800], [1440, 900], [1920, 1080],
];

// Anything past the window's sides, or wider than the box that holds it.
// Text that shortens with "…" is meant to be wider.
const misfits = (page) => page.evaluate(() => {
  const shortens = ".pn, .desc, .sub, .h-sub, .pc-desc, .li-desc";
  return [...document.querySelectorAll(".app *:not(svg *):not(input)")].filter((el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const spills = getComputedStyle(el).display !== "inline" && !el.matches(shortens) && el.scrollWidth > el.clientWidth + 1;
    return r.left < -0.5 || r.right > window.innerWidth + 0.5 || spills;
  }).map((el) => `${el.className}: ${el.textContent.slice(0, 30)}`);
});

for (const [width, height] of SIZES) {
  test(`everything fits at ${width} x ${height}`, async ({ app }) => {
    await app.page.setViewportSize({ width, height });
    expect(await misfits(app.page)).toEqual([]);
    const rows = await app.page.$$eval(".topbar > button", (all) => new Set(all.map((b) => {
      const r = b.getBoundingClientRect();
      return Math.round(r.top + r.height / 2);
    })).size);
    expect(rows, "top bar buttons share one row").toBe(1);
    const cut = await app.page.$$eval(".trow .pn", (all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(cut, "part numbers show in full").toEqual([]);

    // A long number and big money still fit.
    await app.select("FAB-1002");
    await app.type("Part number", "WELDMENT-FRAME-LEFT-HAND-0001-X");
    await app.type("Unit Cost ($)", "9876.5432");
    expect(await misfits(app.page)).toEqual([]);
    await app.select("SA-2010");
    const qty = app.page.getByLabel("Quantity of WELDMENT-FRAME-LEFT-HAND-0001-X");
    await qty.fill("125");
    await qty.press("Enter");
    await expect(app.total).toHaveText(/^\$1,234,/);
    expect(await misfits(app.page)).toEqual([]);
  });
}

for (const width of [641, 768, 1024]) {
  test(`library parts can be dragged into the BOM at ${width} wide`, async ({ app }) => {
    await app.page.setViewportSize({ width, height: 900 });
    await app.drag(app.lib("CLN-0832"), app.row("FAB-1002"), 0.8);
    expect(await app.where("CLN-0832")).toEqual([2, "SA-2010", "FAB-1002"]);
  });
}

test("on a phone, scrolling reaches the library", async ({ app }) => {
  await app.page.setViewportSize({ width: 360, height: 740 });
  await app.lib("CLN-0832").scrollIntoViewIfNeeded();
  await expect(app.lib("CLN-0832")).toBeInViewport();
});
