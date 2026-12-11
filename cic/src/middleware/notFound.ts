import type { RequestHandler } from "express";
import { AppError } from "../utils/errors";

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, "NOT_FOUND", "Resource not found"));
};
