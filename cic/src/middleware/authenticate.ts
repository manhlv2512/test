import { createHash, timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { AppError } from "../utils/errors";

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/** Returns the header value only when it appears exactly once on the request. */
function singleHeader(req: Request, name: string): string | undefined {
  let count = 0;
  for (let i = 0; i < req.rawHeaders.length; i += 2) {
    if (req.rawHeaders[i]?.toLowerCase() === name) count++;
  }
  return count === 1 ? req.get(name) : undefined;
}

/** Key-pair authentication: x-api-key + x-api-secret, constant-time comparison. */
export function authenticate(apiKey: string, apiSecret: string): RequestHandler {
  const expectedKey = sha256(apiKey);
  const expectedSecret = sha256(apiSecret);
  return (req, _res, next) => {
    const key = singleHeader(req, "x-api-key");
    const secret = singleHeader(req, "x-api-secret");
    // Hash first so both buffers have equal length; evaluate both to keep timing uniform.
    const keyOk = timingSafeEqual(sha256(key ?? ""), expectedKey) && key !== undefined;
    const secretOk = timingSafeEqual(sha256(secret ?? ""), expectedSecret) && secret !== undefined;
    if (keyOk && secretOk) return next();
    next(new AppError(401, "UNAUTHORIZED", "Invalid or missing API credentials"));
  };
}
