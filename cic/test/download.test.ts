import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { post, startApp, type TestApp } from "./helpers";

let app: TestApp;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

test("maps YcIDs and env config into the CIC payload", async () => {
  const res = await post(app, "/api/v1/cic/download", { YcIDs: ["TPB260616.0014.R11T"] });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { files: ["a"] });
  const call = app.mock.calls.filter((c) => c.path === "/download").at(-1)!;
  assert.match(call.headers.authorization ?? "", /^Bearer /);
  assert.deepEqual(call.body, {
    Info: { API_SOURCEAPPID: "EB.IT" },
    Data: { KenhTraCuu: "CIC_RT", YcIDs: ["TPB260616.0014.R11T"], UserAction: "1" },
  });
});

const invalid: Record<string, unknown> = {
  empty: { YcIDs: [] },
  missing: {},
  duplicates: { YcIDs: ["a", "a"] },
  "not strings": { YcIDs: [1] },
  "too many": { YcIDs: Array.from({ length: 101 }, (_, i) => `id${i}`) },
  "client sets UserAction": { YcIDs: ["a"], UserAction: "9" },
  "client sets KenhTraCuu": { YcIDs: ["a"], KenhTraCuu: "X" },
};
for (const [name, body] of Object.entries(invalid)) {
  test(`400 and no upstream call: ${name}`, async () => {
    const before = app.mock.calls.length;
    const res = await post(app, "/api/v1/cic/download", body);
    assert.equal(res.status, 400);
    assert.equal(app.mock.calls.length, before);
  });
}

test("streams binary files with a sanitized Content-Disposition", async () => {
  const payload = Buffer.alloc(200_000, 7);
  app.mock.routes["/download"] = (_c, res) => {
    res.writeHead(200, {
      "Content-Type": "application/pdf",
      "Content-Length": String(payload.length),
      "Content-Disposition": 'attachment; filename="../../etc/pass wd.pdf"',
      "Set-Cookie": "session=internal",
    });
    res.end(payload);
  };
  const res = await post(app, "/api/v1/cic/download", { YcIDs: ["x"] });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  assert.equal(res.headers.get("content-disposition"), 'attachment; filename="pass_wd.pdf"');
  assert.equal(res.headers.get("set-cookie"), null);
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(payload));
});

test("upstream error maps to the error contract", async () => {
  app.mock.routes["/download"] = (_c, res) => { res.writeHead(500); res.end(); };
  const res = await post(app, "/api/v1/cic/download", { YcIDs: ["x"] });
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error.code, "CIC_UPSTREAM_ERROR");
});
