'use strict';

const { getUserRoomName } = require('../rooms');

const MESSAGE_EVENT = 'message';

class MessageService {
  /** @param {import('socket.io').Server} io */
  constructor(io) {
    this.io = io;
  }

  /**
   * Kiểm tra room và emit payload tới từng client online.
   *
   * @param {{data: unknown, clientIds: string[]}} input
   */
  async emitToClients({ data, clientIds }) {
    const uniqueClientIds = [...new Set(clientIds)];
    const roomStatuses = await Promise.all(
      uniqueClientIds.map(async (clientId) => {
        const room = getUserRoomName(clientId);
        const sockets = await this.io.in(room).fetchSockets();
        return { clientId, room, socketCount: sockets.length };
      }),
    );

    const delivered = [];
    const offline = [];

    for (const roomStatus of roomStatuses) {
      if (roomStatus.socketCount === 0) {
        offline.push({
          clientId: roomStatus.clientId,
          room: roomStatus.room,
        });
        continue;
      }

      // Giữ đúng contract: event "message", payload đúng bằng data.
      this.io.to(roomStatus.room).emit(MESSAGE_EVENT, data);
      delivered.push(roomStatus);
    }

    return {
      event: MESSAGE_EVENT,
      uniqueClientCount: uniqueClientIds.length,
      delivered,
      offline,
    };
  }
}

module.exports = { MESSAGE_EVENT, MessageService };
