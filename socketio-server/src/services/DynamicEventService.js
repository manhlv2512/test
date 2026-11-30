'use strict';

const { USER_ROOM_PREFIX } = require('../rooms');

const RESERVED_EVENT_NAMES = new Set([
  'connect',
  'connect_error',
  'disconnect',
  'disconnecting',
  'events:list',
  'events:register',
  'events:unregister',
  'message',
]);

class DynamicEventService {
  /**
   * @param {import('socket.io').Server} io
   * @param {import('../eventStore').EventStore} store
   * @param {Console} [logger]
   */
  constructor(io, store, logger = console) {
    this.io = io;
    this.store = store;
    this.logger = logger;
  }

  list() {
    return this.store.list();
  }

  bindAll(socket) {
    for (const event of this.store.list()) {
      if (this.isReservedName(event.name)) {
        this.logger.warn(
          `[events] Bỏ qua event đã lưu dùng tên dành riêng: ${event.name}`,
        );
        continue;
      }
      this.bind(socket, event);
    }
  }

  bind(socket, event) {
    socket.__dynamicEventHandlers ||= new Map();
    if (socket.__dynamicEventHandlers.has(event.name)) {
      return;
    }

    const handler = (payload) => {
      this.logger.log(`[event:${event.name}] từ ${socket.id}:`, payload);
      this.io.to(event.name).emit(event.name, {
        from: socket.id,
        payload,
        at: new Date().toISOString(),
      });
    };

    socket.__dynamicEventHandlers.set(event.name, handler);
    socket.join(event.name);
    socket.on(event.name, handler);
  }

  register(name, meta = {}) {
    const normalizedName = typeof name === 'string' ? name.trim() : name;
    if (typeof normalizedName === 'string' && this.isReservedName(normalizedName)) {
      throw new Error(`Tên event "${normalizedName}" được dành riêng`);
    }

    const result = this.store.register(normalizedName, meta);
    for (const socket of this.io.of('/').sockets.values()) {
      this.bind(socket, result.event);
    }
    this.io.emit('events:list', this.list());
    return result;
  }

  unregister(name) {
    const normalizedName = String(name || '').trim();
    const removed = this.store.unregister(normalizedName);
    if (!removed) {
      return false;
    }

    for (const socket of this.io.of('/').sockets.values()) {
      const handler = socket.__dynamicEventHandlers?.get(normalizedName);
      if (handler) {
        socket.off(normalizedName, handler);
        socket.__dynamicEventHandlers.delete(normalizedName);
      }
      socket.leave(normalizedName);
    }
    this.io.emit('events:list', this.list());
    return true;
  }

  isReservedName(name) {
    return name.startsWith(USER_ROOM_PREFIX) || RESERVED_EVENT_NAMES.has(name);
  }
}

module.exports = { DynamicEventService, RESERVED_EVENT_NAMES };
