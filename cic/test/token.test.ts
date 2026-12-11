import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { post, startApp, validQuery, type TestApp } from "./helpers";

let app: TestApp;
beforeEach(async () => { app = await startApp(); });
afterEach(async () => { await app.close(); });

test("reuses the cached token across requests", async () => {
  await post(app, "/api/v1/cic/query", validQuery);
  await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(app.mock.count("/login"), 1);
});

test("concurrent requests share one login call", async () => {
  const original = app.mock.routes["/login"]!;
  app.mock.routes["/login"] = (c, res) => setTimeout(() => original(c, res), 100);
  const results = await Promise.all(Array.from({ length: 5 }, () => post(app, "/api/v1/cic/query", validQuery)));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal(app.mock.count("/login"), 1);
});

test("login body comes from env", async () => {
  await post(app, "/api/v1/cic/query", validQuery);
  assert.deepEqual(app.mock.calls.find((c) => c.path === "/login")!.body, { Username: "user", Password: "pass" });
});

test("on 401 refreshes the token and replays exactly once", async () => {
  let n = 0;
  app.mock.routes["/query"] = (c, res) => {
    if (n++ === 0) { res.writeHead(401); res.end(); return; }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ auth: c.headers.authorization }));
  };
  const res = await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.auth, "Bearer tok-2");
  assert.equal(app.mock.count("/login"), 2);
  assert.equal(app.mock.count("/query"), 2);
});

test("persistent 403 gives 502 CIC_AUTH_FAILED without a retry loop", async () => {
  app.mock.routes["/query"] = (_c, res) => { res.writeHead(403); res.end(); };
  const res = await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error.code, "CIC_AUTH_FAILED");
  assert.equal(app.mock.count("/query"), 2);
  assert.equal(app.mock.count("/login"), 2);
});

test("login response without a token gives CIC_INVALID_TOKEN_RESPONSE", async () => {
  app.mock.routes["/login"] = (_c, res) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"Data":{}}'); };
  const res = await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error.code, "CIC_INVALID_TOKEN_RESPONSE");
  assert.equal(app.mock.count("/query"), 0);
});

test("login rejected by CIC gives CIC_AUTH_FAILED", async () => {
  app.mock.routes["/login"] = (_c, res) => { res.writeHead(401); res.end(); };
  const res = await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error.code, "CIC_AUTH_FAILED");
});

test("query timeout returns 504 and is not retried", async () => {
  await app.close();
  app = await startApp({ CIC_QUERY_TIMEOUT_MS: "200" });
  app.mock.routes["/query"] = () => { /* never answers */ };
  const res = await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(res.status, 504);
  assert.equal((await res.json()).error.code, "CIC_TIMEOUT");
  assert.equal(app.mock.count("/query"), 1);
});
