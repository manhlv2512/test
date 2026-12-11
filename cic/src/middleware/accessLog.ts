import type { RequestHandler } from "express";
import type { Logger } from "../utils/logger";

export function accessLog(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const started = Date.now();
    res.on("finish", () => {
      logger.info("request", {
        requestId: res.locals.requestId,
        method: req.method,
        route: req.originalUrl.split("?")[0],
        statusCode: res.statusCode,
        durationMs: Date.now() - started,
      });
    });
    next();
  };
}
