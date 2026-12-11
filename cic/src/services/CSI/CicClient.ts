import { randomUUID } from "node:crypto";
import type { CicConfig } from "../../config";
import { AppError } from "../../utils/errors";
import type { Logger } from "../../utils/logger";
import type { QueryInput } from "../../schemas/CSI";
import type { TokenManager } from "./TokenManager";
import { discard, postJson, readJson } from "../../utils/upstream";

export interface CicGateway {
  query(input: QueryInput, signal?: AbortSignal): Promise<{ transId: string; data: unknown }>;
  /** Returns an upstream 2xx response whose body has not been consumed. */
  download(ids: string[], signal?: AbortSignal): Promise<Response>;
}

export class CicClient implements CicGateway {
  constructor(
    private readonly cfg: CicConfig,
    private readonly tokens: TokenManager,
    private readonly logger: Logger,
  ) {}

  async query(input: QueryInput, signal?: AbortSignal): Promise<{ transId: string; data: unknown }> {
    const c = this.cfg;
    const transId = c.transIdPrefix + randomUUID().replaceAll("-", "");
    const payload = {
      TransID: transId,
      Info: { API_SOURCEAPPID: c.sourceAppId },
      Data: {
        USER_CREATE: c.userCreate,
        USER_APPROVAL: c.userApproval,
        CheckInHouse: c.checkInHouse,
        MaSP: input.MaSP,
        CCCD_HoChieu: input.CCCD_HoChieu,
        MSDN_QDTL_GPDT: c.msdnQdtlGpdt,
        TenKH: input.TenKH,
        MucDich: c.mucDich,
        LoaiGT: input.LoaiGT,
        MaxEffectiveDays: c.maxEffectiveDays,
      },
    };
    const res = await this.call("query", c.queryPath, payload, c.queryTimeoutMs, signal);
    return { transId, data: await readJson(res) };
  }

  async download(ids: string[], signal?: AbortSignal): Promise<Response> {
    const c = this.cfg;
    const payload = {
      Info: { API_SOURCEAPPID: c.sourceAppId },
      Data: { KenhTraCuu: c.queryChannel, YcIDs: ids, UserAction: c.downloadUserAction },
    };
    return this.call("download", c.downloadPath, payload, c.downloadTimeoutMs, signal);
  }

  /**
   * Authenticated POST. On 401/403 the token is dropped and the request is replayed
   * exactly once. Timeouts, 429 and 5xx are never retried to avoid duplicate business requests.
   */
  private async call(
    operation: string,
    path: string,
    payload: unknown,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const token = await this.tokens.getToken();
      const started = Date.now();
      const res = await postJson(
        this.cfg.baseUrl + path,
        payload,
        timeoutMs,
        { Authorization: `Bearer ${token}` },
        signal,
      );
      this.logger.info("upstream", {
        upstreamOperation: operation,
        upstreamStatus: res.status,
        attempt: attempt + 1,
        durationMs: Date.now() - started,
      });

      if ((res.status === 401 || res.status === 403) && attempt === 0) {
        await discard(res);
        this.tokens.invalidate(token);
        continue;
      }
      if (res.ok) return res;

      await discard(res);
      throw statusToError(res.status);
    }
  }
}

function statusToError(status: number): AppError {
  if (status === 401 || status === 403) return new AppError(502, "CIC_AUTH_FAILED", "CIC authentication failed");
  if (status === 400 || status === 422) return new AppError(422, "CIC_REQUEST_REJECTED", "CIC rejected the request");
  if (status === 429) return new AppError(503, "CIC_UNAVAILABLE", "CIC is temporarily unavailable");
  return new AppError(502, "CIC_UPSTREAM_ERROR", "CIC returned an error");
}
