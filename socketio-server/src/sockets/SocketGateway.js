'use strict';

const { createSocketAuthMiddleware } = require('../middleware/socketAuth');

class SocketGateway {
  /**
   * @param {{
   *   io: import('socket.io').Server,
   *   authenticator: import('../auth/hmacAuth').HmacAuthenticator,
   *   dynamicEventService: import('../services/DynamicEventService').DynamicEventService,
   *   logger?: Console
   * }} options
   */
  constructor({ io, authenticator, dynamicEventService, logger = console }) {
    this.io = io;
    this.authenticator = authenticator;
    this.dynamicEventService = dynamicEventService;
    this.logger = logger;
    this.handleConnection = this.handleConnection.bind(this);
  }

  register() {
    this.io.use(createSocketAuthMiddleware(this.authenticator));
    this.io.on('connection', this.handleConnection);
  }

  handleConnection(socket) {
    socket.join(socket.data.userRoom);
    this.logger.log(
      `[socket] ${socket.id} authenticated as ${socket.data.clientId}; room=${socket.data.userRoom}`,
    );

    this.dynamicEventService.bindAll(socket);
    socket.emit('events:list', this.dynamicEventService.list());

    socket.on('events:register', (data, ack) => {
      try {
        const result = this.dynamicEventService.register(
          data && data.name,
          (data && data.meta) || {},
        );
        this.acknowledge(ack, { ok: true, ...result });
      } catch (err) {
        this.acknowledge(ack, { ok: false, error: err.message });
      }
    });

    socket.on('events:unregister', (data, ack) => {
      const removed = this.dynamicEventService.unregister(data && data.name);
      this.acknowledge(ack, { ok: removed });
    });

    socket.on('events:list', (_data, ack) => {
      this.acknowledge(ack, this.dynamicEventService.list());
    });

    socket.on('disconnect', (reason) => {
      this.logger.log(`[socket] ${socket.id} disconnected: ${reason}`);
    });
  }

  acknowledge(callback, payload) {
    if (typeof callback === 'function') {
      callback(payload);
    }
  }
}

module.exports = { SocketGateway };
