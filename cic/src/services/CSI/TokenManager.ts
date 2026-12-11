import type { CicConfig } from "../../config";
import { AppError } from "../../utils/errors";
import type { Logger } from "../../utils/logger";
import { discard, getByPath, postJson, readJson } from "../../utils/upstream";

const REFRESH_MARGIN_MS = 30_000;

export class TokenManager {
  private cached: { token: string; expiresAt: number } | undefined;
  private inflight: Promise<string> | undefined;

  constructor(
    private readonly cfg: CicConfig,
    private readonly logger: Logger,
    private readonly now: () => number = Date.now,
  ) {}

  /** Returns a valid token; concurrent callers share a single login call. */
  getToken(): Promise<string> {
    if (this.cached && this.cached.expiresAt - this.now() > REFRESH_MARGIN_MS) {
      return Promise.resolve(this.cached.token);
    }
    if (!this.inflight) {
      this.inflight = this.login().finally(() => {
        this.inflight = undefined;
      });
    }
    return this.inflight;
  }

  /** Drop the cached token if it is still the one that was rejected. */
  invalidate(token: string): void {
    if (this.cached?.token === token) this.cached = undefined;
  }

  private async login(): Promise<string> {
    const started = Date.now();
    const res = await postJson(
      this.cfg.baseUrl + this.cfg.loginPath,
      { Username: this.cfg.username, Password: this.cfg.password },
      this.cfg.loginTimeoutMs,
    );
    this.logger.info("upstream", {
      upstreamOperation: "login",
      upstreamStatus: res.status,
      durationMs: Date.now() - started,
    });

    if (!res.ok) {
      await discard(res);
      if (res.status === 429) throw new AppError(503, "CIC_UNAVAILABLE", "CIC is temporarily unavailable");
      if (res.status >= 500) throw new AppError(502, "CIC_UPSTREAM_ERROR", "CIC returned an error");
      throw new AppError(502, "CIC_AUTH_FAILED", "CIC authentication failed");
    }

    const payload = await readJson(res);
    const token = getByPath(payload, this.cfg.tokenJsonPath);
    if (typeof token !== "string" || token.trim() === "") {
      throw new AppError(502, "CIC_INVALID_TOKEN_RESPONSE", "CIC login response has no valid token");
    }

    let ttlSeconds = this.cfg.tokenTtlSeconds;
    if (this.cfg.tokenExpiresInJsonPath) {
      const raw = Number(getByPath(payload, this.cfg.tokenExpiresInJsonPath));
      if (Number.isFinite(raw) && raw > 0) ttlSeconds = raw;
    }
    this.cached = { token, expiresAt: this.now() + ttlSeconds * 1000 };
    return token;
  }
}
