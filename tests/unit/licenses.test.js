// Everything the built app ships with has its license text in public/licenses.txt.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("every shipped package is listed at its installed version", () => {
  const licenses = read("public/licenses.txt");
  const { packages } = JSON.parse(read("package-lock.json"));
  const shipped = [...Object.keys(JSON.parse(read("package.json")).dependencies), "scheduler"];
  for (const name of shipped) {
    assert.ok(licenses.includes(`\n${name} ${packages[`node_modules/${name}`].version}\n`), `${name} is missing or out of date`);
  }
});
