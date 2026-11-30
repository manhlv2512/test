'use strict';

const { SocketServerApplication } = require('./application');
const { createAuthenticatorFromEnv } = require('./auth/hmacAuth');
const { loadConfig } = require('./config');

async function main() {
  const config = loadConfig();
  const authenticator = createAuthenticatorFromEnv();
  const application = new SocketServerApplication({
    config,
    authenticator,
  });

  console.log(`[auth] Đã nạp ${authenticator.credentialCount} key pair`);
  await application.start();

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[server] Nhận ${signal}, đang shutdown...`);

    const forceExitTimer = setTimeout(() => {
      console.error('[server] Shutdown timeout');
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    try {
      await application.stop();
      clearTimeout(forceExitTimer);
      process.exit(0);
    } catch (err) {
      console.error('[server] Shutdown thất bại:', err);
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
