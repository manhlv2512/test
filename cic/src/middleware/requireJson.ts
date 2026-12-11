import type { RequestHandler } from "express";
import { AppError } from "../utils/errors";

export const requireJson: RequestHandler = (req, _res, next) => {
  if (!req.is("application/json")) {
    return next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json"));
  }
  next();
};
