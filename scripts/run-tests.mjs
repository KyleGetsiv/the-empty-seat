// scripts/run-tests.mjs
// Runs every scripts/test-*.ts that needs no database or network, and fails
// if any fails or if test files have gone missing. Used by `npm test` and CI.
//
// NEEDS_DATABASE lists tests that talk to Supabase; they run in a separate
// job once a staging database exists.
// MIN_TEST_FILES is a floor, raised whenever a test file is added. It exists
// so a change cannot pass by deleting the tests that would have caught it.

import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const NEEDS_DATABASE = new Set(["test-rls.ts"]);
const MIN_TEST_FILES = 13;

const files = readdirSync("scripts")
  .filter((f) => /^test-.*\.ts$/.test(f) && !NEEDS_DATABASE.has(f))
  .sort();

if (files.length < MIN_TEST_FILES) {
  console.error(
    `[tests] found ${files.length} test files, expected at least ${MIN_TEST_FILES}. ` +
      "A test file was removed or renamed. Restore it, or lower MIN_TEST_FILES and say why in the pull request.",
  );
  process.exit(1);
}

const failed = [];
for (const f of files) {
  const r = spawnSync("npx", ["tsx", `scripts/${f}`], { stdio: "inherit" });
  if (r.status !== 0) failed.push(f);
}

if (failed.length > 0) {
  console.error(`\n[tests] ${failed.length} of ${files.length} test files failed: ${failed.join(", ")}`);
  process.exit(1);
}
console.log(`\n[tests] all ${files.length} test files passed`);
