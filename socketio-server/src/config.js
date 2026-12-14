'use strict';

const path = require('node:path');

function parsePort(value, name) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} phải là số nguyên từ 1 đến 65535 (nhận được: ${value})`);
  }
  return port;
}

function parseCorsOrigin(value) {
  if (!value || value.trim() === '*') {
    return '*';
  }
  const origins = value
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    throw new Error('CORS_ORIGINS không hợp lệ');
  }
  return origins;
}

function loadConfig(env = process.env) {
  const httpPort = parsePort(env.PORT || '3001', 'PORT');
  const socketPort = parsePort(env.SOCKET_PORT || '3000', 'SOCKET_PORT');

  if (httpPort === socketPort) {
    throw new Error(`PORT và SOCKET_PORT không được trùng nhau (cả hai đều là ${httpPort})`);
  }

  return Object.freeze({
    host: env.HOST || '0.0.0.0',
    httpPort,
    socketPort,
    eventsFile: path.resolve(
      env.EVENTS_FILE || path.join(process.cwd(), 'data', 'events.json'),
    ),
    socketPath: env.SOCKET_PATH || '/socket.io',
    corsOrigin: parseCorsOrigin(env.CORS_ORIGINS),
    jsonBodyLimit: env.JSON_BODY_LIMIT || '1mb',
  });
}

module.exports = { loadConfig };
