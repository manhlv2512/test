'use strict';

const { SocketServerApplication } = require('./application');
const { createAuthenticatorFromEnv } = require('./auth/hmacAuth');
const { loadConfig } = require('./config');
const { logger } = require('./logger');

async function main() {
  const config = loadConfig();
  const authenticator = createAuthenticatorFromEnv();
  const application = new SocketServerApplication({
    config,
    authenticator,
  });

  logger.info({ msg: 'server starting', keyPairs: authenticator.credentialCount });
  await application.start();

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ msg: 'shutdown', signal });

    const forceExitTimer = setTimeout(() => {
      logger.error({ msg: 'shutdown timeout' });
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    try {
      await application.stop();
      await logger.close();
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (err) {
      logger.error({ msg: 'shutdown failed', error: err.message });
      await logger.close();
      process.exit(1);
    }
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] Không thể khởi động:', err);
  process.exit(1);
});
