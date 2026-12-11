import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { AUTH, post, startApp, validQuery, type TestApp } from "./helpers";

let app: TestApp;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

test("/health needs no credentials and does not call CIC", async () => {
  const res = await fetch(app.base + "/health");
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, "ok");
  assert.equal(app.mock.calls.length, 0);
});

for (const [name, headers] of Object.entries({
  "no headers": {},
  "missing secret": { "x-api-key": "test-key" },
  "missing key": { "x-api-secret": "test-secret" },
  "wrong secret": { "x-api-key": "test-key", "x-api-secret": "nope" },
  "wrong key": { "x-api-key": "nope", "x-api-secret": "test-secret" },
  "empty values": { "x-api-key": "", "x-api-secret": "" },
})) {
  test(`401 for ${name}, upstream untouched`, async () => {
    const before = app.mock.calls.length;
    const res = await post(app, "/api/v1/cic/query", validQuery, headers as Record<string, string>);
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.error.code, "UNAUTHORIZED");
    assert.ok(body.requestId);
    assert.equal(app.mock.calls.length, before);
  });
}

test("401 when x-api-key is sent twice", async () => {
  const status = await new Promise<number>((resolve, reject) => {
    const url = new URL(app.base + "/api/v1/cic/query");
    const req = http.request(
      url,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": ["test-key", "test-key"], "x-api-secret": "test-secret" },
      },
      (res) => { res.resume(); resolve(res.statusCode ?? 0); },
    );
    req.on("error", reject);
    req.end(JSON.stringify(validQuery));
  });
  assert.equal(status, 401);
});

test("accepts the correct key pair and echoes x-request-id", async () => {
  const res = await post(app, "/api/v1/cic/query", validQuery, { ...AUTH, "x-request-id": "abc-123" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-request-id"), "abc-123");
  assert.equal((await res.json()).requestId, "abc-123");
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("credentials never reach the logs", async () => {
  await post(app, "/api/v1/cic/query", validQuery);
  const all = app.logs.join("\n");
  assert.ok(all.length > 0);
  for (const secret of ["test-key", "test-secret", "tok-", "pass", "010000000305", "Nguyễn"]) {
    assert.ok(!all.includes(secret), `log leaked ${secret}`);
  }
});
