import type { ErrorRequestHandler } from "express";
import { AppError } from "../utils/errors";
import type { Logger } from "../utils/logger";

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err, req, res, _next) => {
    const id = res.locals.requestId as string | undefined;
    let appError: AppError;

    if (err instanceof AppError) {
      appError = err;
    } else if (err?.type === "entity.too.large") {
      appError = new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
    } else if (err?.type === "entity.parse.failed") {
      appError = new AppError(400, "VALIDATION_ERROR", "Request body is not valid JSON");
    } else if (typeof err?.status === "number" && err.status >= 400 && err.status < 500) {
      appError = new AppError(400, "VALIDATION_ERROR", "Request is invalid");
    } else {
      logger.error("unhandled error", {
        requestId: id,
        route: req.originalUrl.split("?")[0],
        stack: err instanceof Error ? err.stack : String(err),
      });
      appError = new AppError(500, "INTERNAL_ERROR", "Internal server error");
    }

    if (appError.code !== "INTERNAL_ERROR") {
      logger.warn("request failed", { requestId: id, code: appError.code, status: appError.status });
    }

    // Headers already sent (e.g. a failed file stream) or client gone: cannot send JSON.
    if (res.headersSent || res.destroyed) {
      res.destroy();
      return;
    }
    res.status(appError.status).json({
      requestId: id,
      error: {
        code: appError.code,
        message: appError.message,
        ...(appError.details ? { details: appError.details } : {}),
      },
    });
  };
}
