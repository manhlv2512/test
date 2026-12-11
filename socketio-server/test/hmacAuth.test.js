'use strict';

const crypto = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AuthError,
  HmacAuthenticator,
  PERMISSIONS,
  buildHttpSignaturePayload,
  buildSocketSignaturePayload,
  loadKeyPairs,
  sha256Hex,
  signHmac,
} = require('../src/auth/hmacAuth');

const SOCKET_SECRET = 'socket-secret-with-at-least-32-bytes-value';
const API_SECRET = 'backend-secret-with-at-least-32-bytes-value';

function createAuthenticator({ clientIds } = {}) {
  const socketKey = {
    keyId: 'socket-client',
    secret: SOCKET_SECRET,
    permissions: [PERMISSIONS.SOCKET_CONNECT],
  };
  if (clientIds) {
    socketKey.clientIds = clientIds;
  }

  const credentials = loadKeyPairs(
    JSON.stringify([
      socketKey,
      {
        keyId: 'spring-integrator',
        secret: API_SECRET,
        permissions: [PERMISSIONS.MESSAGE_EMIT],
      },
    ]),
  );
  return new HmacAuthenticator(credentials, { maxClockSkewMs: 60_000 });
}

function createSocketRequest(overrides = {}) {
  const request = {
    keyId: 'socket-client',
    clientId: 'client-123',
    timestamp: String(Date.now()),
    nonce: crypto.randomBytes(16).toString('hex'),
    ...overrides,
  };
  request.payload = buildSocketSignaturePayload(request);
  request.signature = overrides.signature || signHmac(SOCKET_SECRET, request.payload);
  request.permission = PERMISSIONS.SOCKET_CONNECT;
  return request;
}

test('xác thực Socket.IO HMAC hợp lệ — key không bind clientIds', () => {
  const authenticator = createAuthenticator();
  const principal = authenticator.authenticate(createSocketRequest());
  assert.equal(principal.keyId, 'socket-client');
  assert.equal(principal.allowAllClientIds, true);
  assert.deepEqual(principal.clientIds, []);
});

test('xác thực Socket.IO HMAC hợp lệ — key bind clientIds cụ thể', () => {
  const authenticator = createAuthenticator({ clientIds: ['client-123'] });
  const principal = authenticator.authenticate(createSocketRequest());
  assert.equal(principal.keyId, 'socket-client');
  assert.equal(principal.allowAllClientIds, false);
  assert.deepEqual(principal.clientIds, ['client-123']);
});

test('từ chối replay cùng nonce', () => {
  const authenticator = createAuthenticator();
  const request = createSocketRequest();
  authenticator.authenticate(request);

  assert.throws(
    () => authenticator.authenticate(request),
    (err) => err instanceof AuthError && err.code === 'replayed_nonce',
  );
});

test('từ chối signature sai và timestamp hết hạn', () => {
  const authenticator = createAuthenticator();
  assert.throws(
    () => authenticator.authenticate(createSocketRequest({ signature: '0'.repeat(64) })),
    (err) => err instanceof AuthError && err.code === 'invalid_signature',
  );

  assert.throws(
    () =>
      authenticator.authenticate(
        createSocketRequest({ timestamp: String(Date.now() - 120_000) }),
      ),
    (err) => err instanceof AuthError && err.code === 'expired_timestamp',
  );
});

test('từ chối key không có permission', () => {
  const authenticator = createAuthenticator();
  const request = createSocketRequest({ keyId: 'spring-integrator' });
  request.payload = buildSocketSignaturePayload(request);
  request.signature = signHmac(API_SECRET, request.payload);

  assert.throws(
    () => authenticator.authenticate(request),
    (err) =>
      err instanceof AuthError &&
      err.code === 'permission_denied' &&
      err.statusCode === 403,
  );
});

test('xác thực canonical HTTP payload với hash raw body', () => {
  const authenticator = createAuthenticator();
  const body = Buffer.from('{"data":{"text":"hello"},"clientIds":["client-123"]}');
  const request = {
    keyId: 'spring-integrator',
    method: 'POST',
    requestPath: '/api/messages/emit',
    timestamp: String(Date.now()),
    nonce: crypto.randomBytes(16).toString('hex'),
    bodyHash: sha256Hex(body),
  };
  const payload = buildHttpSignaturePayload(request);

  const principal = authenticator.authenticate({
    keyId: request.keyId,
    timestamp: request.timestamp,
    nonce: request.nonce,
    signature: signHmac(API_SECRET, payload),
    payload,
    permission: PERMISSIONS.MESSAGE_EMIT,
  });

  assert.equal(principal.keyId, 'spring-integrator');
});
