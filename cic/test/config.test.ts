import assert from "node:assert/strict";
import { test } from "node:test";
import { ConfigError, loadConfig } from "../src/config";
import { testEnv } from "./helpers";

test("applies documented defaults", () => {
  const c = loadConfig(testEnv("http://127.0.0.1:1"));
  assert.equal(c.port, 3000);
  assert.equal(c.cic.mucDich, 1);
  assert.equal(c.cic.maxEffectiveDays, 30);
  assert.equal(c.cic.checkInHouse, 0);
  assert.equal(c.cic.queryChannel, "CIC_RT");
  assert.equal(c.cic.downloadUserAction, "1");
  assert.equal(c.cic.msdnQdtlGpdt, "");
});

test("names the missing variable but never its value", () => {
  const env = testEnv("http://127.0.0.1:1");
  delete (env as Record<string, string | undefined>).CIC_PASSWORD;
  assert.throws(() => loadConfig(env), (e: Error) => e instanceof ConfigError && e.message.includes("CIC_PASSWORD"));
});

test("rejects out-of-range numbers", () => {
  assert.throws(() => loadConfig(testEnv("http://127.0.0.1:1", { CIC_MAX_EFFECTIVE_DAYS: "400" })), /CIC_MAX_EFFECTIVE_DAYS/);
  assert.throws(() => loadConfig(testEnv("http://127.0.0.1:1", { PORT: "abc" })), /PORT/);
});

test("requires https outside test", () => {
  assert.throws(
    () => loadConfig(testEnv("http://cic.example.com", { NODE_ENV: "production" })),
    /https/,
  );
  assert.doesNotThrow(() => loadConfig(testEnv("https://cic.example.com/", { NODE_ENV: "production" })));
});
