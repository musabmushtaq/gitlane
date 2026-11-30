// Smoke test: the frontend entry files exist and the page loads its script and stylesheet.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../src/index.html", import.meta.url), "utf8");

test("index.html loads the stylesheet and the main script", () => {
  assert.match(html, /href="styles\.css"/);
  assert.match(html, /src="main\.js"/);
});

test("index.html has the graph container", () => {
  assert.match(html, /id="graph"/);
});
