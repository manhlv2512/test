import express, { type Express } from "express";
import helmet from "helmet";
import type { Config } from "./config";
import { accessLog, errorHandler, noStore, notFound, requestId } from "./middleware";
import { createRoutes } from "./routes";
import type { CicGateway } from "./services/CSI/CicClient";
import type { Logger } from "./utils/logger";

export interface AppDeps {
  config: Config;
  logger: Logger;
  cic: CicGateway;
}

export function createApp(deps: AppDeps): Express {
  const { config, logger } = deps;
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);

  app.use(requestId);
  app.use(helmet());
  app.use(noStore);
  app.use(accessLog(logger));

  app.use(createRoutes(deps));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}
