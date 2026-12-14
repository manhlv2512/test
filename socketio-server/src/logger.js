'use strict';

function log(level, context) {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    ...context,
  }) + '\n';

  // info  → stdout: hoạt động bình thường, Docker thu vào stream="stdout"
  // warn/error → stderr: cần chú ý, Docker thu vào stream="stderr"
  if (level === 'error' || level === 'warn') {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

const logger = {
  info:  (context) => log('info',  context),
  warn:  (context) => log('warn',  context),
  error: (context) => log('error', context),
  close: () => Promise.resolve(),
};

module.exports = { logger };
