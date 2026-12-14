'use strict';

const { io } = require('socket.io-client');
const { createSocketAuth } = require('./hmacAuth');

/**
 * Bọc socket.io-client với các helper tiện dụng để làm việc với
 * dynamic events server (đăng ký / hủy / liệt kê event).
 */
class EventsClient {
  /**
   * @param {string} [url] - URL của server (mặc định http://localhost:3000).
   * @param {import('socket.io-client').ManagerOptions & import('socket.io-client').SocketOptions} [opts]
   * @param {{keyId?:string, secret?:string, clientId?:string|number}} [credentials]
   */
  constructor(
    url = process.env.SOCKET_URL || process.env.URL || 'http://localhost:3000',
    opts = {},
    credentials = {},
  ) {
    this.url = url;

    const socketOptions = { ...opts };
    if (!socketOptions.auth) {
      const authCredentials = {
        keyId: credentials.keyId ?? process.env.SOCKET_KEY_ID,
        secret: credentials.secret ?? process.env.SOCKET_SECRET,
        clientId: credentials.clientId ?? process.env.CLIENT_ID,
      };
      // Validate ngay khi tạo client. Socket.IO gọi callback lại khi reconnect,
      // nên các lần kết nối sau luôn có timestamp/nonce mới.
      let initialAuth = createSocketAuth(authCredentials);
      socketOptions.auth = (callback) => {
        const auth = initialAuth || createSocketAuth(authCredentials);
        initialAuth = null;
        callback(auth);
      };
    }

    if (!socketOptions.path && process.env.SOCKET_PATH) {
      socketOptions.path = process.env.SOCKET_PATH;
    }

    // Cho phép self-signed cert khi SOCKET_REJECT_UNAUTHORIZED=false (dev/SIT only)
    if (
      process.env.SOCKET_REJECT_UNAUTHORIZED === 'false' &&
      !socketOptions.rejectUnauthorized
    ) {
      socketOptions.rejectUnauthorized = false;
    }

    this.socket = io(url, socketOptions);
  }

  /** Chờ tới khi kết nối thành công. */
  connect() {
    return new Promise((resolve, reject) => {
      this.socket.once('connect', () => resolve(this.socket.id));
      this.socket.once('connect_error', (err) => reject(err));
    });
  }

  /**
   * Đăng ký một event mới (động) trên server.
   * @param {string} name
   * @param {object} [meta]
   * @returns {Promise<object>} kết quả { ok, created, event }
   */
  register(name, meta = {}) {
    return this._emitWithAck('events:register', { name, meta });
  }

  /**
   * Hủy đăng ký một event.
   * @param {string} name
   * @returns {Promise<object>} { ok }
   */
  unregister(name) {
    return this._emitWithAck('events:unregister', { name });
  }

  /**
   * Lấy danh sách event hiện tại.
   * @returns {Promise<object[]>}
   */
  list() {
    return this._emitWithAck('events:list', null);
  }

  /**
   * Lắng nghe một event bất kỳ (kể cả event động đã đăng ký).
   * @param {string} name
   * @param {(payload: any) => void} handler
   */
  on(name, handler) {
    this.socket.on(name, handler);
    return this;
  }

  /**
   * Gửi (emit) một event tới server.
   * @param {string} name
   * @param {any} payload
   */
  emit(name, payload) {
    this.socket.emit(name, payload);
    return this;
  }

  close() {
    this.socket.close();
  }

  /**
   * @private
   */
  _emitWithAck(event, data) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`ack timeout: ${event}`)), 8000);
      this.socket.emit(event, data, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
    });
  }
}

module.exports = { EventsClient };
