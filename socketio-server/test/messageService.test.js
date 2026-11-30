'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { MessageService } = require('../src/services/MessageService');

function createIo(roomSocketCounts) {
  const emitted = [];
  return {
    emitted,
    in(room) {
      return {
        async fetchSockets() {
          return Array.from({ length: roomSocketCounts[room] || 0 }, () => ({}));
        },
      };
    },
    to(room) {
      return {
        emit(event, payload) {
          emitted.push({ room, event, payload });
        },
      };
    },
  };
}

test('MessageService emit đúng payload và phân loại room online/offline', async () => {
  const io = createIo({ user_client1: 2 });
  const service = new MessageService(io);
  const data = { orderId: 10, status: 'COMPLETED' };

  const result = await service.emitToClients({
    data,
    clientIds: ['client1', 'client2', 'client1'],
  });

  assert.equal(result.uniqueClientCount, 2);
  assert.deepEqual(result.delivered, [
    { clientId: 'client1', room: 'user_client1', socketCount: 2 },
  ]);
  assert.deepEqual(result.offline, [
    { clientId: 'client2', room: 'user_client2' },
  ]);
  assert.deepEqual(io.emitted, [
    { room: 'user_client1', event: 'message', payload: data },
  ]);
  assert.equal(io.emitted[0].payload, data);
});
