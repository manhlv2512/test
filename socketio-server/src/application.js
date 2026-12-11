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

    // HTTP server: Express API — Spring Boot gọi vào đây.
    this.expressApp = express();
    this.configureHttpMiddleware();
    this.httpServer = http.createServer(this.expressApp);

    // Socket server: Socket.IO riêng — AngularJS kết nối vào đây.
    this.socketHttpServer = http.createServer();
    this.io = new Server(this.socketHttpServer, {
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

    const listenOn = (server, port) =>
      new Promise((resolve, reject) => {
        const onError = (err) => reject(err);
        server.once('error', onError);
        server.listen(port, this.config.host, () => {
          server.off('error', onError);
          resolve();
        });
      });

    await Promise.all([
      listenOn(this.httpServer, this.config.httpPort),
      listenOn(this.socketHttpServer, this.config.socketPort),
    ]);

    this.started = true;
    this.logger.log(
      `[server] http   → http://${this.config.host}:${this.config.httpPort}  (API)`,
    );
    this.logger.log(
      `[server] socket → http://${this.config.host}:${this.config.socketPort}  (Socket.IO)`,
    );
    this.logger.log(
      `[server] restoredEvents=${this.eventStore.list().length}`,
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

    const closeServer = (server) =>
      new Promise((resolve) => server.close(() => resolve()));

    await Promise.all([
      new Promise((resolve) => this.io.close(() => resolve())),
      closeServer(this.httpServer),
    ]);

    this.started = false;
  }
}

module.exports = { SocketServerApplication };
