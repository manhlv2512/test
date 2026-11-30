'use strict';

const crypto = require('node:crypto');

function requiredString(value, name) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Thiếu ${name}`);
  }
  return value.trim();
}

function requiredSecret(value, name) {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') < 32) {
    throw new Error(`${name} phải dài ít nhất 32 bytes`);
  }
  // Không trim secret vì khoảng trắng có thể là một phần của khóa.
  return value;
}

function createNonce() {
  return crypto.randomBytes(16).toString('hex');
}

function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function buildSocketPayload({ keyId, clientId, timestamp, nonce }) {
  return JSON.stringify(['socket.connect', keyId, clientId, timestamp, nonce]);
}

function buildHttpPayload({ keyId, method, requestPath, timestamp, nonce, bodyHash }) {
  return JSON.stringify([
    'http.request',
    keyId,
    method.toUpperCase(),
    requestPath,
    timestamp,
    nonce,
    bodyHash,
  ]);
}

/** Tạo auth object mới cho mỗi lần Socket.IO connect/reconnect. */
function createSocketAuth({ keyId, secret, clientId }) {
  keyId = requiredString(keyId, 'SOCKET_KEY_ID');
  secret = requiredSecret(secret, 'SOCKET_SECRET');
  clientId = requiredString(
    clientId === undefined || clientId === null ? '' : String(clientId),
    'CLIENT_ID',
  );

  const timestamp = String(Date.now());
  const nonce = createNonce();
  const payload = buildSocketPayload({ keyId, clientId, timestamp, nonce });

  return {
    keyId,
    clientId,
    timestamp,
    nonce,
    signature: sign(secret, payload),
  };
}

/**
 * Tạo headers HMAC cho đúng raw body sẽ gửi đi.
 * @param {{keyId:string, secret:string, method:string, requestPath:string, body:string|Buffer}} input
 */
function createHttpAuthHeaders({ keyId, secret, method, requestPath, body }) {
  keyId = requiredString(keyId, 'API_KEY_ID');
  secret = requiredSecret(secret, 'API_SECRET');

  const timestamp = String(Date.now());
  const nonce = createNonce();
  const bodyHash = crypto.createHash('sha256').update(body).digest('hex');
  const payload = buildHttpPayload({
    keyId,
    method,
    requestPath,
    timestamp,
    nonce,
    bodyHash,
  });

  return {
    'x-api-key': keyId,
    'x-timestamp': timestamp,
    'x-nonce': nonce,
    'x-signature': sign(secret, payload),
  };
}

module.exports = {
  createHttpAuthHeaders,
  createSocketAuth,
};
