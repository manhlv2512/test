import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { post, startApp, validQuery, type TestApp } from "./helpers";

let app: TestApp;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

test("maps body fields and env config into the CIC payload", async () => {
  const res = await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.data, { result: "ok" });

  const call = app.mock.calls.filter((c) => c.path === "/query").at(-1)!;
  assert.match(call.headers.authorization ?? "", /^Bearer tok-\d+$/);
  assert.equal(body.transId, call.body.TransID);
  assert.match(call.body.TransID, /^T[0-9a-f]{32}$/);
  assert.deepEqual({ ...call.body, TransID: undefined }, {
    TransID: undefined,
    Info: { API_SOURCEAPPID: "EB.IT" },
    Data: {
      USER_CREATE: "creator",
      USER_APPROVAL: "approver",
      CheckInHouse: 0,
      MaSP: "S11T",
      CCCD_HoChieu: "010000000305",
      MSDN_QDTL_GPDT: "",
      TenKH: "Nguyễn Văn 305",
      MucDich: 1,
      LoaiGT: 1,
      MaxEffectiveDays: 30,
    },
  });
});

test("TransID differs between requests", async () => {
  const a = await (await post(app, "/api/v1/cic/query", validQuery)).json();
  const b = await (await post(app, "/api/v1/cic/query", validQuery)).json();
  assert.notEqual(a.transId, b.transId);
});

const invalid: Record<string, unknown> = {
  "missing TenKH": { ...validQuery, TenKH: undefined },
  "blank TenKH": { ...validQuery, TenKH: "   " },
  "missing CCCD": { ...validQuery, CCCD_HoChieu: undefined },
  "LoaiGT string": { ...validQuery, LoaiGT: "1" },
  "LoaiGT zero": { ...validQuery, LoaiGT: 0 },
  "bad MaSP": { ...validQuery, MaSP: "X99" },
  "client sets TransID": { ...validQuery, TransID: "evil" },
  "client sets MucDich": { ...validQuery, MucDich: 9 },
  "client sets Info": { ...validQuery, Info: { API_SOURCEAPPID: "x" } },
  "not an object": [],
};
for (const [name, body] of Object.entries(invalid)) {
  test(`400 and no upstream call: ${name}`, async () => {
    const before = app.mock.calls.length;
    const res = await post(app, "/api/v1/cic/query", body);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error.code, "VALIDATION_ERROR");
    assert.equal(app.mock.calls.length, before);
  });
}

test("400 for malformed JSON, 415 for wrong content type", async () => {
  assert.equal((await post(app, "/api/v1/cic/query", "{oops")).status, 400);
  const res = await fetch(app.base + "/api/v1/cic/query", {
    method: "POST",
    headers: { "Content-Type": "text/plain", "x-api-key": "test-key", "x-api-secret": "test-secret" },
    body: "x",
  });
  assert.equal(res.status, 415);
});

test("unknown route returns 404 JSON", async () => {
  const res = await fetch(app.base + "/nope");
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, "NOT_FOUND");
});

test("upstream status mapping", async () => {
  const cases: Array<[number, number, string]> = [
    [400, 422, "CIC_REQUEST_REJECTED"],
    [422, 422, "CIC_REQUEST_REJECTED"],
    [429, 503, "CIC_UNAVAILABLE"],
    [500, 502, "CIC_UPSTREAM_ERROR"],
  ];
  for (const [upstream, status, code] of cases) {
    app.mock.routes["/query"] = (_c, res) => { res.writeHead(upstream); res.end("secret internal detail"); };
    const res = await post(app, "/api/v1/cic/query", validQuery);
    const body = await res.json();
    assert.equal(res.status, status);
    assert.equal(body.error.code, code);
    assert.ok(!JSON.stringify(body).includes("secret internal detail"));
  }
});

test("502 when CIC returns malformed JSON", async () => {
  app.mock.routes["/query"] = (_c, res) => { res.writeHead(200); res.end("<html>"); };
  const res = await post(app, "/api/v1/cic/query", validQuery);
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error.code, "CIC_INVALID_RESPONSE");
});
