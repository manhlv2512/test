import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { AppError } from "../utils/errors";

/** Per-IP limit. Runs before authentication so key guessing is throttled too. */
export function rateLimiter(opts: { windowMs: number; max: number }): RequestHandler {
  return rateLimit({
    windowMs: opts.windowMs,
    limit: opts.max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, "RATE_LIMITED", "Too many requests")),
  });
}
