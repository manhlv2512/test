'use strict';

const path = require('node:path');

function parsePort(value) {
  const port = Number(value || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT phải là số nguyên từ 1 đến 65535');
  }
  return port;
}

function parseCorsOrigin(value) {
  if (!value || value.trim() === '*') {
    return '*';
  }

  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS không hợp lệ');
  }

  return origins;
}

function loadConfig(env = process.env) {
  return Object.freeze({
    host: env.HOST || '0.0.0.0',
    port: parsePort(env.PORT),
    eventsFile: path.resolve(
      env.EVENTS_FILE || path.join(process.cwd(), 'data', 'events.json'),
    ),
    corsOrigin: parseCorsOrigin(env.CORS_ORIGINS),
    jsonBodyLimit: env.JSON_BODY_LIMIT || '1mb',
  });
}

module.exports = { loadConfig };
