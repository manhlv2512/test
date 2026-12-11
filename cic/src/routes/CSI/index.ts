import express, { type Router } from "express";
import type { CSIController } from "../../controllers/CSI";

/** Routes of the CSI domain, mounted under /api/v1/cic. */
export function createCsiRouter(controller: CSIController): Router {
  const router = express.Router();
  router.post("/query", controller.query);
  router.post("/query-batch", controller.queryBatch);
  router.post("/download", controller.download);
  return router;
}
