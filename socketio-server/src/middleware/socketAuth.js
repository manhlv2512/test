'use strict';

const {
  AuthError,
  PERMISSIONS,
  buildSocketSignaturePayload,
} = require('../auth/hmacAuth');
const { getUserRoomName, normalizeClientId } = require('../rooms');

/**
 * @param {import('../auth/hmacAuth').HmacAuthenticator} authenticator
 */
function createSocketAuthMiddleware(authenticator) {
  return (socket, next) => {
    const handshakeAuth = socket.handshake.auth;
    const auth = handshakeAuth && typeof handshakeAuth === 'object' ? handshakeAuth : {};
    const clientId = normalizeClientId(auth.clientId);

    try {
      if (!clientId) {
        throw new AuthError('invalid_client_id');
      }

      const payload = buildSocketSignaturePayload({
        keyId: auth.keyId,
        clientId,
        timestamp: auth.timestamp,
        nonce: auth.nonce,
      });
      const principal = authenticator.authenticate({
        keyId: auth.keyId,
        timestamp: auth.timestamp,
        nonce: auth.nonce,
        signature: auth.signature,
        payload,
        permission: PERMISSIONS.SOCKET_CONNECT,
      });

      if (!principal.allowAllClientIds && !principal.clientIds.includes(clientId)) {
        throw new AuthError('client_id_not_allowed', 403);
      }

      socket.data.auth = principal;
      socket.data.clientId = clientId;
      socket.data.userRoom = getUserRoomName(clientId);
      return next();
    } catch (err) {
      const reason = err instanceof AuthError ? err.code : 'authentication_error';
      console.warn(
        `[auth:socket] Từ chối kết nối; keyId=${auth.keyId || '-'}; clientId=${clientId || '-'}; reason=${reason}`,
      );
      return next(new Error('Unauthorized'));
    }
  };
}

module.exports = { createSocketAuthMiddleware };
