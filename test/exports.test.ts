import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { CHUNK_LOAD_MESSAGES as rootMessages } from "../dist/index.js";
import { CHUNK_LOAD_MESSAGES as detectMessages } from "../src/detect.ts";

test("package root re-exports CHUNK_LOAD_MESSAGES", () => {
  assert.deepEqual([...rootMessages], [...detectMessages]);
});

test("only the public install entry is declared side-effectful", () => {
  const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

  assert.deepEqual(packageJson.sideEffects, [packageJson.exports["./install"].import]);
});
