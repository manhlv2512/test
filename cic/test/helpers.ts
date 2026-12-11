import http, { type IncomingHttpHeaders, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app";
import { CicClient } from "../src/services/CSI/CicClient";
import { loadConfig } from "../src/config";
import { createLogger } from "../src/utils/logger";
import { TokenManager } from "../src/services/CSI/TokenManager";

export const API_KEY = "test-key";
export const API_SECRET = "test-secret";
export const AUTH = { "x-api-key": API_KEY, "x-api-secret": API_SECRET };

export interface Call {
  path: string;
  headers: IncomingHttpHeaders;
  body: any;
}
type Route = (call: Call, res: ServerResponse) => void;

export interface MockCic {
  url: string;
  calls: Call[];
  routes: Record<string, Route>;
  count(path: string): number;
  close(): Promise<void>;
}

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};

export async function startMockCic(): Promise<MockCic> {
  let logins = 0;
  const mock: MockCic = {
    url: "",
    calls: [],
    count: (path) => mock.calls.filter((c) => c.path === path).length,
    routes: {
      "/login": (_c, res) => json(res, 200, { Data: { Token: `tok-${++logins}` } }),
      "/query": (_c, res) => json(res, 200, { result: "ok" }),
      "/download": (_c, res) => json(res, 200, { files: ["a"] }),
    },
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
  const server = http.createServer((req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      const call: Call = { path: req.url ?? "", headers: req.headers, body: raw ? JSON.parse(raw) : undefined };
      mock.calls.push(call);
      (mock.routes[call.path] ?? ((_c, r) => json(r, 404, {})))(call, res);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  mock.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return mock;
}

export function testEnv(mockUrl: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    NODE_ENV: "test",
    INBOUND_API_KEY: API_KEY,
    INBOUND_API_SECRET: API_SECRET,
    CIC_BASE_URL: mockUrl,
    CIC_LOGIN_PATH: "/login",
    CIC_QUERY_PATH: "/query",
    CIC_DOWNLOAD_PATH: "/download",
    CIC_USERNAME: "user",
    CIC_PASSWORD: "pass",
    CIC_TOKEN_JSON_PATH: "Data.Token",
    CIC_SOURCE_APP_ID: "EB.IT",
    CIC_USER_CREATE: "creator",
    CIC_USER_APPROVAL: "approver",
    CIC_TRANS_ID_PREFIX: "T",
    LOG_LEVEL: "error",
    ...extra,
  };
}

export interface TestApp {
  base: string;
  mock: MockCic;
  logs: string[];
  close(): Promise<void>;
}

export async function startApp(extraEnv: Record<string, string> = {}): Promise<TestApp> {
  const mock = await startMockCic();
  const config = loadConfig(testEnv(mock.url, extraEnv));
  const logs: string[] = [];
  const logger = createLogger("debug", (l) => logs.push(l));
  const cic = new CicClient(config.cic, new TokenManager(config.cic, logger), logger);
  const server = createApp({ config, logger, cic }).listen(0, "127.0.0.1");
  await new Promise<void>((r) => server.once("listening", r));
  return {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    mock,
    logs,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
      await mock.close();
    },
  };
}

export function post(app: TestApp, path: string, body: unknown, headers: Record<string, string> = AUTH) {
  return fetch(app.base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export const validQuery = { TenKH: "Nguyễn Văn 305", CCCD_HoChieu: "010000000305", LoaiGT: 1, MaSP: "S11T" };
