'use strict';

const { createHttpAuthHeaders } = require('./hmacAuth');

class MessageApiClient {
  /**
   * @param {string} [baseUrl]
   * @param {{keyId?:string, secret?:string}} [credentials]
   */
  constructor(
    baseUrl = process.env.API_URL || process.env.URL || 'http://localhost:3001',
    credentials = {},
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.keyId = credentials.keyId || process.env.API_KEY_ID;
    this.secret = credentials.secret || process.env.API_SECRET;
  }

  /**
   * @param {unknown} data
   * @param {Array<string|number>} clientIds
   */
  async emitMessage(data, clientIds) {
    const method = 'POST';
    const requestPath = '/api/messages/emit';
    const body = JSON.stringify({ data, clientIds });
    const authHeaders = createHttpAuthHeaders({
      keyId: this.keyId,
      secret: this.secret,
      method,
      requestPath,
      body,
    });

    const response = await fetch(`${this.baseUrl}${requestPath}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...authHeaders,
      },
      body,
    });
    const result = await response.json();

    if (!response.ok) {
      const err = new Error(`API trả về HTTP ${response.status}: ${result.error || 'unknown error'}`);
      err.status = response.status;
      err.response = result;
      throw err;
    }

    return result;
  }
}

module.exports = { MessageApiClient };
