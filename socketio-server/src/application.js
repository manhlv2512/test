'use strict';

const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');
const { PERMISSIONS } = require('./auth/hmacAuth');
const { MessageController } = require('./controllers/messageController');
const { EventStore } = require('./eventStore');
const { requireApiAuth } = require('./middleware/requireApiAuth');
const { createMessageRouter } = require('./routes/messageRoutes');
const { DynamicEventService } = require('./services/DynamicEventService');
const { MessageService } = require('./services/MessageService');
const { SocketGateway } = require('./sockets/SocketGateway');

class SocketServerApplication {
  /**
   * @param {{
   *   config: ReturnType<import('./config').loadConfig>,
   *   authenticator: import('./auth/hmacAuth').HmacAuthenticator,
   *   logger?: Console
   * }} options
   */
  constructor({ config, authenticator, logger = console }) {
    this.config = config;
    this.authenticator = authenticator;
    this.logger = logger;
    this.started = false;

    this.eventStore = new EventStore(config.eventsFile);
    this.eventStore.load();

    this.expressApp = express();
    this.configureHttpMiddleware();

    this.httpServer = http.createServer(this.expressApp);
    this.io = new Server(this.httpServer, {
      cors: { origin: config.corsOrigin },
    });

    this.messageService = new MessageService(this.io);
    this.messageController = new MessageController(this.messageService);
    this.dynamicEventService = new DynamicEventService(
      this.io,
      this.eventStore,
      logger,
    );
    this.socketGateway = new SocketGateway({
      io: this.io,
      authenticator,
      dynamicEventService: this.dynamicEventService,
      logger,
    });

    this.configureRoutes();
    this.socketGateway.register();
    this.configureErrorHandling();
  }

  configureHttpMiddleware() {
    this.expressApp.disable('x-powered-by');
    this.expressApp.use(
      express.json({
        limit: this.config.jsonBodyLimit,
        verify(req, _res, buffer) {
          // HMAC phải hash đúng bytes đã gửi, không stringify lại req.body.
          req.rawBody = Buffer.from(buffer);
        },
      }),
    );
  }

  configureRoutes() {
    this.expressApp.get('/health', (_req, res) => {
      res.json({ ok: true });
    });

    this.expressApp.use(
      '/api/messages',
      requireApiAuth(this.authenticator, PERMISSIONS.MESSAGE_EMIT),
      createMessageRouter(this.messageController),
    );
  }

  configureErrorHandling() {
    this.expressApp.use((err, _req, res, _next) => {
      if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ ok: false, error: 'JSON không hợp lệ' });
      }
      if (err && err.type === 'entity.too.large') {
        return res.status(413).json({ ok: false, error: 'Request body quá lớn' });
      }

      this.logger.error('[http] lỗi xử lý request:', err);
      return res.status(500).json({ ok: false, error: 'Internal server error' });
    });
  }

  async start() {
    if (this.started) {
      return;
    }

    await new Promise((resolve, reject) => {
      const onError = (err) => reject(err);
      this.httpServer.once('error', onError);
      this.httpServer.listen(this.config.port, this.config.host, () => {
        this.httpServer.off('error', onError);
        resolve();
      });
    });

    this.started = true;
    this.logger.log(
      `[server] listening on http://${this.config.host}:${this.config.port}; restoredEvents=${this.eventStore.list().length}`,
    );
  }

  async stop() {
    if (!this.started) {
      return;
    }

    try {
      this.eventStore.persist();
    } catch (err) {
      this.logger.error('[events] Không thể persist khi shutdown:', err);
    }

    await new Promise((resolve) => {
      this.io.close(() => resolve());
    });
    this.started = false;
  }
}

module.exports = { SocketServerApplication };
