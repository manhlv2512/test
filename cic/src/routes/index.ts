import express, { type Router } from "express";
import type { Config } from "../config";
import { CSIController } from "../controllers/CSI";
import { authenticate, rateLimiter, requireJson } from "../middleware";
import type { CicGateway } from "../services/CSI/CicClient";
import type { Logger } from "../utils/logger";
import { createCsiRouter } from "./CSI";

export interface RouteDeps {
  config: Config;
  logger: Logger;
  cic: CicGateway;
}

/** Health route (public) plus every business domain router. Add new domains here. */
export function createRoutes(deps: RouteDeps): Router {
  const { config } = deps;
  const router = express.Router();

  router.get("/health", (_req, res) => {
    res.json({ status: "ok", requestId: res.locals.requestId });
  });

  router.use(
    "/api/v1/cic",
    rateLimiter(config.rateLimit),
    authenticate(config.inbound.apiKey, config.inbound.apiSecret),
    requireJson,
    express.json({ limit: config.jsonBodyLimit, type: "application/json" }),
    createCsiRouter(new CSIController(deps)),
  );

  return router;
}
