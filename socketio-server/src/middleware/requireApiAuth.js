'use strict';

const {
  AuthError,
  buildHttpSignaturePayload,
  sha256Hex,
} = require('../auth/hmacAuth');

/**
 * Xác thực một HTTP route bằng HMAC headers.
 *
 * @param {import('../auth/hmacAuth').HmacAuthenticator} authenticator
 * @param {string} permission
 */
function requireApiAuth(authenticator, permission) {
  return (req, res, next) => {
    const keyId = req.get('x-api-key');
    const timestamp = req.get('x-timestamp');
    const nonce = req.get('x-nonce');
    const signature = req.get('x-signature');
    const rawBody = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.alloc(0);
    const bodyHash = sha256Hex(rawBody);

    try {
      const payload = buildHttpSignaturePayload({
        keyId,
        method: req.method,
        requestPath: req.originalUrl,
        timestamp,
        nonce,
        bodyHash,
      });

      req.auth = authenticator.authenticate({
        keyId,
        timestamp,
        nonce,
        signature,
        payload,
        permission,
      });
      return next();
    } catch (err) {
      const statusCode = err instanceof AuthError ? err.statusCode : 401;
      const publicError = statusCode === 403 ? 'Forbidden' : 'Unauthorized';
      const reason = err instanceof AuthError ? err.code : 'authentication_error';

      console.warn(
        `[auth:http] Từ chối ${req.method} ${req.originalUrl}; keyId=${keyId || '-'}; reason=${reason}`,
      );
      res.set('Cache-Control', 'no-store');
      if (statusCode === 401) {
        res.set('WWW-Authenticate', 'HMAC');
      }
      return res.status(statusCode).json({ ok: false, error: publicError });
    }
  };
}

module.exports = { requireApiAuth };
