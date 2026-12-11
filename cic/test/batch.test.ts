import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { post, startApp, type TestApp } from "./helpers";

const URL = "/api/v1/cic/query-batch";

// Nguyễn Văn A has two documents, so he appears twice.
const dossier = {
  subjects: [
    { idCard: "001", docType: 1, fullName: "Nguyễn Văn A" },
    { idCard: "B002", docType: 2, fullName: "Nguyễn Văn A" },
    { idCard: "003", docType: 1, fullName: "Trần Thị B" },
    { idCard: "004", docType: 1, fullName: "Lê Văn C" },
  ],
  productTypes: ["S11T", "R11T"],
};

let app: TestApp;
beforeEach(async () => { app = await startApp(); });
afterEach(async () => { await app.close(); });

test("queries every subject for every product and keeps request order", async () => {
  const res = await post(app, URL, dossier);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.deepEqual(body.summary, { subjects: 4, requests: 8, success: 8, failed: 0 });
  assert.equal(app.mock.count("/query"), 8);
  assert.equal(app.mock.count("/login"), 1); // one shared login for all parallel calls

  assert.deepEqual(
    body.subjects.map((s: any) => [s.index, s.idCard, s.docType, s.fullName, s.results.map((r: any) => r.productType)]),
    [
      [0, "001", 1, "Nguyễn Văn A", ["S11T", "R11T"]],
      [1, "B002", 2, "Nguyễn Văn A", ["S11T", "R11T"]],
      [2, "003", 1, "Trần Thị B", ["S11T", "R11T"]],
      [3, "004", 1, "Lê Văn C", ["S11T", "R11T"]],
    ],
  );
  assert.ok(body.subjects.every((s: any) => s.results.every((r: any) => r.status === "SUCCESS" && r.transId && r.data.result === "ok")));

  const sent = app.mock.calls.filter((c) => c.path === "/query").map((c) => c.body);
  assert.equal(new Set(sent.map((b) => b.TransID)).size, 8);
  const one = sent.find((b) => b.Data.CCCD_HoChieu === "B002" && b.Data.MaSP === "R11T");
  assert.equal(one.Data.TenKH, "Nguyễn Văn A");
  assert.equal(one.Data.LoaiGT, 2);
  assert.equal(one.Data.USER_CREATE, "creator");
});

test("only the requested products are queried", async () => {
  const res = await post(app, URL, { ...dossier, productTypes: ["R11T"] });
  const body = await res.json();
  assert.deepEqual(body.summary, { subjects: 4, requests: 4, success: 4, failed: 0 });
  assert.ok(app.mock.calls.filter((c) => c.path === "/query").every((c) => c.body.Data.MaSP === "R11T"));
});

test("one failing call does not fail the batch", async () => {
  app.mock.routes["/query"] = (c, res) => {
    if (c.body.Data.CCCD_HoChieu === "003" && c.body.Data.MaSP === "R11T") {
      res.writeHead(500); res.end("internal detail"); return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end('{"result":"ok"}');
  };
  const res = await post(app, URL, dossier);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.summary, { subjects: 4, requests: 8, success: 7, failed: 1 });
  const failed = body.subjects[2].results.find((r: any) => r.status === "FAILED");
  assert.equal(failed.productType, "R11T");
  assert.equal(failed.error.code, "CIC_UPSTREAM_ERROR");
  assert.ok(!JSON.stringify(body).includes("internal detail"));
});

test("runs calls in parallel but never above CIC_BATCH_CONCURRENCY", async () => {
  await app.close();
  app = await startApp({ CIC_BATCH_CONCURRENCY: "3" });
  let inflight = 0;
  let max = 0;
  app.mock.routes["/query"] = (_c, res) => {
    max = Math.max(max, ++inflight);
    setTimeout(() => {
      inflight--;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
    }, 60);
  };
  const started = Date.now();
  const res = await post(app, URL, dossier);
  const elapsed = Date.now() - started;
  assert.equal((await res.json()).summary.success, 8);
  assert.equal(max, 3);
  assert.ok(elapsed < 8 * 60, `expected parallel execution, took ${elapsed}ms`);
});

const one = { idCard: "1", docType: 1, fullName: "A" };
const invalid: Record<string, unknown> = {
  "no subjects": { subjects: [], productTypes: ["S11T"] },
  "missing subjects": { productTypes: ["S11T"] },
  "missing productTypes": { subjects: [one] },
  "empty productTypes": { subjects: [one], productTypes: [] },
  "unknown product": { subjects: [one], productTypes: ["X99"] },
  "duplicate product": { subjects: [one], productTypes: ["S11T", "S11T"] },
  "duplicate subject": { subjects: [one, { ...one, fullName: "B" }], productTypes: ["S11T"] },
  "missing idCard": { subjects: [{ docType: 1, fullName: "A" }], productTypes: ["S11T"] },
  "blank fullName": { subjects: [{ ...one, fullName: " " }], productTypes: ["S11T"] },
  "docType string": { subjects: [{ ...one, docType: "1" }], productTypes: ["S11T"] },
  "docType zero": { subjects: [{ ...one, docType: 0 }], productTypes: ["S11T"] },
  "unknown field on subject": { subjects: [{ ...one, role: "MAIN_BORROWER" }], productTypes: ["S11T"] },
  "unknown top-level field": { ...dossier, TransID: "x" },
  "51 subjects": {
    subjects: Array.from({ length: 51 }, (_, i) => ({ ...one, idCard: `id${i}` })),
    productTypes: ["S11T"],
  },
};
for (const [name, body] of Object.entries(invalid)) {
  test(`400 and no upstream call: ${name}`, async () => {
    const res = await post(app, URL, body);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "VALIDATION_ERROR");
    assert.equal(app.mock.calls.length, 0);
  });
}

test("400 when the batch needs more CIC calls than CIC_BATCH_MAX_REQUESTS", async () => {
  await app.close();
  app = await startApp({ CIC_BATCH_MAX_REQUESTS: "7" });
  const res = await post(app, URL, dossier); // needs 8
  assert.equal(res.status, 400);
  assert.match(JSON.stringify(await res.json()), /limit is 7/);
  assert.equal(app.mock.calls.length, 0);
});

test("requires the key pair", async () => {
  assert.equal((await post(app, URL, dossier, {})).status, 401);
  assert.equal(app.mock.calls.length, 0);
});

test("customer data is not written to the logs", async () => {
  await post(app, URL, dossier);
  const all = app.logs.join("\n");
  for (const secret of ["Nguyễn Văn A", "B002", "003"]) assert.ok(!all.includes(secret), `log leaked ${secret}`);
});
