'use strict';

/**
 * Chạy nhiều client song song, mỗi client có clientId riêng.
 * Sau khi tất cả kết nối, gọi API emit tới toàn bộ clientIds rồi in kết quả.
 *
 * Dùng:
 *   node src/multi-client-demo.js [client-1,client-2,client-3]
 *
 * Mặc định chạy 3 client: client-1, client-2, client-3
 */

const { EventsClient } = require('./client');
const { MessageApiClient } = require('./apiClient');

const clientIds = (process.argv[2] || 'client-1,client-2,client-3')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const SOCKET_URL = process.env.SOCKET_URL || 'http://localhost:4000';
const API_URL = process.env.API_URL || 'http://localhost:4001';
const KEY_ID = process.env.SOCKET_KEY_ID || 'socket-client';
const SECRET = process.env.SOCKET_SECRET;
const API_KEY_ID = process.env.API_KEY_ID || 'spring-integrator';
const API_SECRET = process.env.API_SECRET;

async function connectClient(clientId) {
  const client = new EventsClient(
    SOCKET_URL,
    { reconnection: false },
    { keyId: KEY_ID, secret: SECRET, clientId },
  );

  await client.connect();
  console.log(`[${clientId}] kết nối thành công`);

  client.on('message', (data) => {
    console.log(`[${clientId}] nhận message:`, JSON.stringify(data));
  });

  return client;
}

async function main() {
  console.log(`Khởi động ${clientIds.length} clients: ${clientIds.join(', ')}\n`);

  // Kết nối tất cả song song
  const clients = await Promise.all(clientIds.map(connectClient));

  // Gọi API emit tới tất cả
  const api = new MessageApiClient(API_URL, {
    keyId: API_KEY_ID,
    secret: API_SECRET,
  });

  const data = { type: 'BROADCAST', message: 'Hello all clients', at: new Date().toISOString() };
  console.log(`\nGọi API emit tới: ${clientIds.join(', ')}`);

  const result = await api.emitMessage(data, clientIds);
  console.log('\n--- Kết quả API ---');
  console.log('Delivered:', result.delivered.map((d) => d.clientId));
  console.log('Offline  :', result.offline.map((d) => d.clientId));

  // Chờ 1 giây để nhận message rồi thoát
  await new Promise((resolve) => setTimeout(resolve, 1000));

  for (const client of clients) {
    client.close();
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
