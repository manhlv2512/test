'use strict';

const crypto = require('node:crypto');
const { normalizeClientId } = require('../rooms');

const PERMISSIONS = Object.freeze({
  SOCKET_CONNECT: 'socket:connect',
  MESSAGE_EMIT: 'message:emit',
});
const VALID_PERMISSIONS = new Set(Object.values(PERMISSIONS));
const DEFAULT_MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
const MIN_SECRET_BYTES = 32;
const KEY_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;
const NONCE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const TIMESTAMP_PATTERN = /^\d{10,16}$/;
const SIGNATURE_PATTERN = /^[a-fA-F0-9]{64}$/;
const DUMMY_SECRET = crypto.randomBytes(MIN_SECRET_BYTES);

class AuthError extends Error {
  constructor(code, statusCode = 401) {
    super(code);
    this.name = 'AuthError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

/**
 * Canonical payload cho Socket.IO handshake.
 * JSON array tránh nhập nhằng khi giá trị có ký tự xuống dòng.
 */
function buildSocketSignaturePayload({ keyId, clientId, timestamp, nonce }) {
  return JSON.stringify(['socket.connect', keyId, clientId, timestamp, nonce]);
}

/** Canonical payload cho HTTP request. */
function buildHttpSignaturePayload({
  keyId,
  method,
  requestPath,
  timestamp,
  nonce,
  bodyHash,
}) {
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

/** @param {Buffer|string} value */
function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** @param {string|Buffer} secret @param {string} payload */
function signHmac(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

function signaturesMatch(actualHex, expectedHex) {
  if (
    typeof actualHex !== 'string' ||
    !SIGNATURE_PATTERN.test(actualHex) ||
    typeof expectedHex !== 'string' ||
    !SIGNATURE_PATTERN.test(expectedHex)
  ) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(actualHex, 'hex'),
    Buffer.from(expectedHex, 'hex'),
  );
}

/**
 * Parse danh sách key pair từ AUTH_KEY_PAIRS.
 * Format: [{ keyId, secret, permissions: [...] }]
 */
function loadKeyPairs(rawValue) {
  if (!rawValue) {
    throw new Error('Thiếu biến môi trường AUTH_KEY_PAIRS');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawValue);
  } catch {
    throw new Error('AUTH_KEY_PAIRS phải là JSON hợp lệ');
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('AUTH_KEY_PAIRS phải là array không rỗng');
  }

  const credentials = new Map();
  for (const [index, pair] of parsed.entries()) {
    if (!pair || typeof pair !== 'object' || Array.isArray(pair)) {
      throw new Error(`AUTH_KEY_PAIRS[${index}] phải là object`);
    }

    const { keyId, secret, permissions, clientIds } = pair;
    if (typeof keyId !== 'string' || !KEY_ID_PATTERN.test(keyId)) {
      throw new Error(
        `AUTH_KEY_PAIRS[${index}].keyId chỉ được chứa chữ, số, dấu chấm, gạch dưới hoặc gạch ngang`,
      );
    }
    if (credentials.has(keyId)) {
      throw new Error(`keyId bị trùng trong AUTH_KEY_PAIRS: ${keyId}`);
    }
    if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < MIN_SECRET_BYTES) {
      throw new Error(
        `AUTH_KEY_PAIRS[${index}].secret phải dài ít nhất ${MIN_SECRET_BYTES} bytes`,
      );
    }
    if (!Array.isArray(permissions) || permissions.length === 0) {
      throw new Error(`AUTH_KEY_PAIRS[${index}].permissions phải là array không rỗng`);
    }

    const permissionSet = new Set(permissions);
    for (const permission of permissionSet) {
      if (!VALID_PERMISSIONS.has(permission)) {
        throw new Error(
          `AUTH_KEY_PAIRS[${index}] chứa permission không hợp lệ: ${permission}`,
        );
      }
    }

    const allowedClientIds = new Set();
    if (Array.isArray(clientIds) && clientIds.length > 0) {
      // clientIds là optional — nếu khai báo thì chỉ cho phép đúng danh sách đó.
      // Nếu không khai báo, key được phép dùng mọi clientId (dùng chung một key cho tất cả client).
      for (const rawClientId of clientIds) {
        const clientId = normalizeClientId(rawClientId);
        if (!clientId) {
          throw new Error(`AUTH_KEY_PAIRS[${index}].clientIds chứa clientId không hợp lệ`);
        }
        allowedClientIds.add(clientId);
      }
    }

    credentials.set(keyId, {
      keyId,
      secret,
      permissions: permissionSet,
      clientIds: allowedClientIds,
    });
  }

  return credentials;
}

function readMaxClockSkewMs(value) {
  if (value === undefined || value === '') {
    return DEFAULT_MAX_CLOCK_SKEW_MS;
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1000 || parsed > 60 * 60 * 1000) {
    throw new Error('AUTH_MAX_CLOCK_SKEW_MS phải là số nguyên từ 1000 đến 3600000');
  }
  return parsed;
}

class HmacAuthenticator {
  /**
   * @param {Map<string, {keyId:string, secret:string, permissions:Set<string>, clientIds:Set<string>}>} credentials
   * @param {{maxClockSkewMs?: number}} [options]
   */
  constructor(credentials, options = {}) {
    this.credentials = credentials;
    this.maxClockSkewMs = options.maxClockSkewMs || DEFAULT_MAX_CLOCK_SKEW_MS;
    this.nonceTtlMs = this.maxClockSkewMs * 2;
    this.usedNonces = new Map();
  }

  get credentialCount() {
    return this.credentials.size;
  }

  /**
   * Kiểm tra HMAC, timestamp, permission và nonce chống replay.
   */
  authenticate({ keyId, timestamp, nonce, signature, payload, permission }) {
    if (typeof keyId !== 'string' || !KEY_ID_PATTERN.test(keyId)) {
      throw new AuthError('invalid_key_id');
    }
    if (typeof timestamp !== 'string' || !TIMESTAMP_PATTERN.test(timestamp)) {
      throw new AuthError('invalid_timestamp');
    }
    if (typeof nonce !== 'string' || !NONCE_PATTERN.test(nonce)) {
      throw new AuthError('invalid_nonce');
    }
    if (typeof signature !== 'string' || !SIGNATURE_PATTERN.test(signature)) {
      throw new AuthError('invalid_signature');
    }

    const timestampMs = Number(timestamp);
    if (
      !Number.isSafeInteger(timestampMs) ||
      Math.abs(Date.now() - timestampMs) > this.maxClockSkewMs
    ) {
      throw new AuthError('expired_timestamp');
    }

    const credential = this.credentials.get(keyId);
    // Dùng dummy secret khi key không tồn tại để giảm khác biệt timing.
    const expectedSignature = signHmac(credential ? credential.secret : DUMMY_SECRET, payload);
    if (!credential || !signaturesMatch(signature, expectedSignature)) {
      throw new AuthError('invalid_signature');
    }

    if (!credential.permissions.has(permission)) {
      throw new AuthError('permission_denied', 403);
    }

    this.removeExpiredNonces();
    const nonceKey = `${keyId}:${nonce}`;
    if (this.usedNonces.has(nonceKey)) {
      throw new AuthError('replayed_nonce');
    }
    this.usedNonces.set(nonceKey, Date.now() + this.nonceTtlMs);

    return {
      keyId: credential.keyId,
      permissions: [...credential.permissions],
      // clientIds rỗng nghĩa là key được phép dùng mọi clientId.
      clientIds: [...credential.clientIds],
      allowAllClientIds: credential.clientIds.size === 0,
    };
  }

  removeExpiredNonces() {
    const now = Date.now();
    for (const [nonceKey, expiresAt] of this.usedNonces) {
      if (expiresAt <= now) {
        this.usedNonces.delete(nonceKey);
      }
    }
  }
}

function createAuthenticatorFromEnv(env = process.env) {
  const credentials = loadKeyPairs(env.AUTH_KEY_PAIRS);
  const maxClockSkewMs = readMaxClockSkewMs(env.AUTH_MAX_CLOCK_SKEW_MS);
  return new HmacAuthenticator(credentials, { maxClockSkewMs });
}

module.exports = {
  AuthError,
  DEFAULT_MAX_CLOCK_SKEW_MS,
  HmacAuthenticator,
  PERMISSIONS,
  buildHttpSignaturePayload,
  buildSocketSignaturePayload,
  createAuthenticatorFromEnv,
  loadKeyPairs,
  sha256Hex,
  signHmac,
};
