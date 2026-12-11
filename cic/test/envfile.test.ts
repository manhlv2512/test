import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { ConfigError } from "../src/config";
import { loadEnvFile } from "../src/config/loadEnvFile";

let dir: string;
before(() => { dir = mkdtempSync(join(tmpdir(), "cic-env-")); });
after(() => { rmSync(dir, { recursive: true, force: true }); });

test("throws a clear error when .env is missing", () => {
  assert.throws(
    () => loadEnvFile({}, join(dir, ".env")),
    (e: Error) => e instanceof ConfigError && /Missing \.env file/.test(e.message) && /cp \.env\.template \.env/.test(e.message),
  );
});

test("a directory named .env does not count", () => {
  assert.throws(() => loadEnvFile({}, dir), /Missing \.env file/);
});

test("SKIP_ENV_FILE=true skips the check", () => {
  assert.doesNotThrow(() => loadEnvFile({ SKIP_ENV_FILE: "true" }, join(dir, ".env")));
});

test("loads values and keeps variables already set in the environment", () => {
  const file = join(dir, "present.env");
  writeFileSync(file, 'CIC_TEST_FROM_FILE="hello world"\nCIC_TEST_EXISTING=from-file\n');
  process.env.CIC_TEST_EXISTING = "from-env";
  try {
    loadEnvFile({}, file);
    assert.equal(process.env.CIC_TEST_FROM_FILE, "hello world");
    assert.equal(process.env.CIC_TEST_EXISTING, "from-env");
  } finally {
    delete process.env.CIC_TEST_FROM_FILE;
    delete process.env.CIC_TEST_EXISTING;
  }
});

test("starting the server without .env exits with code 1 and explains why", () => {
  const entry = resolve(__dirname, "../src/index.ts");
  const res = spawnSync(process.execPath, ["--import", pathToFileURL(require.resolve("tsx")).href, entry], {
    cwd: dir, // no .env here
    env: { PATH: process.env.PATH ?? "" },
    encoding: "utf8",
    timeout: 20000,
  });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /Missing \.env file/);
});
