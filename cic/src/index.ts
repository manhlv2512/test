import { createApp } from "./app";
import { CicClient } from "./services/CSI/CicClient";
import { ConfigError, loadConfig } from "./config";
import { loadEnvFile } from "./config/loadEnvFile";
import { TokenManager } from "./services/CSI/TokenManager";
import { createLogger } from "./utils/logger";

function main(): void {
  let config;
  try {
    loadEnvFile();
    config = loadConfig();
  } catch (err) {
    const message = err instanceof ConfigError ? err.message : "Cannot load configuration";
    process.stderr.write(JSON.stringify({ level: "error", time: new Date().toISOString(), msg: message }) + "\n");
    process.exit(1);
  }

  const logger = createLogger(config.logLevel);
  const tokens = new TokenManager(config.cic, logger);
  const cic = new CicClient(config.cic, tokens, logger);
  const app = createApp({ config, logger, cic });

  const server = app.listen(config.port, config.host, () => {
    logger.info("server started", { host: config.host, port: config.port, env: config.nodeEnv });
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("shutting down", { signal });
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => {
      logger.warn("forcing shutdown");
      process.exit(1);
    }, config.shutdownTimeoutMs).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("unhandledRejection", (reason) => {
    logger.error("unhandled rejection", { stack: reason instanceof Error ? reason.stack : String(reason) });
    process.exit(1);
  });
}

main();
