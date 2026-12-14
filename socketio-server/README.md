# Socket.IO Dynamic Events Server

Socket.IO server hỗ trợ:

- Đăng ký event động, lưu bền vững vào JSON.
- Room riêng cho từng client: `user_<clientId>`.
- HTTP API nhận yêu cầu từ Spring Boot và emit `message` tới các client.
- Xác thực Socket.IO và HTTP API bằng HMAC-SHA256.

## Mô hình triển khai

```text
Spring Boot  →  POST :PORT/api/messages/emit  →  Socket.IO Server  →  emit "message"  →  AngularJS clients
                (xác thực HMAC)                   room user_<clientId>                     ws://:SOCKET_PORT
```

---

## Cài đặt & chạy local

```bash
cd socketio-server
npm ci
cp .env.example .env
# Điền AUTH_KEY_PAIRS với secret thật (xem phần Cấu hình bên dưới)
npm run dev
```

Server khởi động hai port:

```
http://0.0.0.0:PORT        → Express HTTP (health + API emit)
http://0.0.0.0:SOCKET_PORT → Socket.IO (AngularJS kết nối)
```

---

## Cấu hình

Tất cả cấu hình qua file `.env`. Xem `.env.example` để biết đầy đủ các biến.

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `AUTH_KEY_PAIRS` | **bắt buộc** | JSON array key pair (xem bên dưới) |
| `PORT` | `4001` | Cổng HTTP API — Spring Boot gọi vào đây |
| `SOCKET_PORT` | `4000` | Cổng Socket.IO — AngularJS kết nối vào đây |
| `HOST` | `0.0.0.0` | Interface lắng nghe |
| `CORS_ORIGINS` | `*` | Origin được phép kết nối Socket.IO (browser) |
| `AUTH_MAX_CLOCK_SKEW_MS` | `300000` | Sai lệch timestamp tối đa (ms) |
| `USER_ROOM_PREFIX` | `user_` | Tiền tố room của từng client |
| `MAX_CLIENT_ID_LENGTH` | `128` | Độ dài tối đa clientId |
| `EVENTS_FILE` | `./data/events.json` | File lưu dynamic event |
| `JSON_BODY_LIMIT` | `1mb` | Giới hạn kích thước request body |

### Cấu hình AUTH_KEY_PAIRS

Tạo hai key riêng theo nguyên tắc ít quyền nhất:

```bash
SOCKET_SECRET="$(openssl rand -hex 32)"
API_SECRET="$(openssl rand -hex 32)"
```

```json
[
  {
    "keyId": "socket-client",
    "secret": "<SOCKET_SECRET>",
    "permissions": ["socket:connect"]
  },
  {
    "keyId": "spring-integrator",
    "secret": "<API_SECRET>",
    "permissions": ["message:emit"]
  }
]
```

- Key `socket:connect` dùng cho AngularJS kết nối Socket.IO. `clientIds` là optional — không khai báo thì cho phép mọi clientId.
- Key `message:emit` dùng cho Spring Boot gọi HTTP API.
- Server từ chối khởi động nếu thiếu `AUTH_KEY_PAIRS` hoặc secret ngắn hơn 32 bytes.

---

## Scripts

| Script | Mô tả |
|--------|-------|
| `npm run dev` | Chạy local với `--watch`, tự restart khi sửa code |
| `npm start` | Chạy từ source (`src/index.js`) |
| `npm test` | Chạy unit test |
| `npm run build` | Bundle source → `dist/server.js` bằng esbuild |
| `npm run package:offline` | Build + đóng gói release `.tgz` |
| `npm run save-image` | Pull và lưu Docker image thành `.tar` |
| `npm run curl:emit` | Sinh curl command có HMAC signature |

---

## Build & đóng gói

### 1. Build artifact

esbuild bundle toàn bộ source và runtime dependencies vào một file duy nhất. Container không cần `npm install`.

```bash
npm run build
# → dist/server.js      ~1.6MB
# → dist/server.js.map
```

### 2. Đóng gói offline release

```bash
npm run package:offline
# → release/socketio-dynamic-events-1.0.0.tgz
# → release/socketio-dynamic-events-1.0.0.tgz.sha256
```

Gói chỉ chứa:

```text
socketio-dynamic-events-1.0.0/
├── dist/server.js
├── dist/server.js.map
├── docker-compose.yml
├── .env.example
└── manifest.json
```

### 3. Lưu Docker image (cluster chưa có internet)

```bash
npm run save-image
# → release/node-20-alpine.tar
```

Hoặc chỉ định image khác:

```bash
node scripts/save-image.mjs node:22-alpine
```

---

## Triển khai

### Máy có internet → chuyển sang server

```bash
# Build và đóng gói
npm run package:offline
npm run save-image

# Copy sang server
scp release/socketio-dynamic-events-1.0.0.tgz user@server:/deploy/
scp release/node-20-alpine.tar               user@server:/deploy/
```

### Trên server offline

```bash
cd /deploy

# 1. Load Docker image
docker load -i node-20-alpine.tar

# 2. Giải nén artifact
tar -xzf socketio-dynamic-events-1.0.0.tgz
cd socketio-dynamic-events-1.0.0

# 3. Cấu hình
cp .env.example .env
# Điền AUTH_KEY_PAIRS, PORT, SOCKET_PORT, CORS_ORIGINS...

# 4. Tạo thư mục data
mkdir -p runtime/dev/data

# 5. Khởi động
docker compose --env-file .env up -d
```

### Xem log

```bash
docker compose --env-file .env logs -f socket-server
```

### Kiểm tra health

```bash
curl http://localhost:4001/health
# {"ok":true}
```

---

## HTTP API

### POST /api/messages/emit

Spring Boot gọi endpoint này để emit message tới các client.

**Headers xác thực:**

```
x-api-key:   <keyId>
x-timestamp: <Unix milliseconds>
x-nonce:     <random hex 32 chars>
x-signature: <HMAC-SHA256 hex>
```

**Body:**

```json
{
  "data": { "type": "ORDER_UPDATED", "orderId": 1001 },
  "clientIds": ["client-123", "client-456"]
}
```

**Response:**

```json
{
  "ok": true,
  "event": "message",
  "requestedClientCount": 2,
  "uniqueClientCount": 2,
  "delivered": [
    { "clientId": "client-123", "room": "user_client-123", "socketCount": 1 }
  ],
  "offline": [
    { "clientId": "client-456", "room": "user_client-456" }
  ]
}
```

**Sinh curl mẫu:**

```bash
node scripts/curl-emit.mjs client-123 '{"type":"ORDER_UPDATED","orderId":1001}'
# Hoặc gọi luôn:
node scripts/curl-emit.mjs client-123 '{"type":"ORDER_UPDATED","orderId":1001}' | bash
```

**Canonical payload để tính signature:**

```js
const bodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
const payload  = JSON.stringify([
  'http.request', keyId, 'POST', '/api/messages/emit',
  timestamp, nonce, bodyHash,
]);
const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
```

Signature hết hạn sau `AUTH_MAX_CLOCK_SKEW_MS` (mặc định 5 phút). Mỗi nonce chỉ dùng một lần.

---

## Socket.IO — xác thực khi kết nối

AngularJS gửi các trường sau trong `handshake.auth`:

```js
{
  keyId:     'socket-client',
  clientId:  'client-123',
  timestamp: String(Date.now()),
  nonce:     '<random hex>',
  signature: '<HMAC-SHA256 hex>',
}
```

**Canonical payload:**

```js
const payload  = JSON.stringify([
  'socket.connect', keyId, clientId, timestamp, nonce,
]);
const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
```

Sau khi xác thực thành công, server join socket vào room `user_<clientId>`. Client nhận message qua event `message`.

---

## Dynamic events

| Event Socket.IO | Payload | Mô tả |
|-----------------|---------|-------|
| `events:register` | `{ name, meta? }` | Đăng ký event động, lưu vào JSON |
| `events:unregister` | `{ name }` | Hủy event |
| `events:list` | – | Lấy danh sách (ack callback) |

Dynamic event không được dùng prefix `user_`. Danh sách được khôi phục từ `EVENTS_FILE` khi restart.

---

## Cấu trúc code

```text
src/
├── index.js                        # entrypoint + graceful shutdown
├── application.js                  # composition root, lifecycle
├── config.js                       # đọc và validate biến môi trường
├── rooms.js                        # USER_ROOM_PREFIX, getUserRoomName
├── auth/
│   └── hmacAuth.js                 # HmacAuthenticator, loadKeyPairs
├── middleware/
│   ├── requireApiAuth.js           # xác thực HTTP API
│   └── socketAuth.js               # xác thực Socket.IO handshake
├── controllers/
│   └── messageController.js        # validate request, gọi MessageService
├── services/
│   ├── MessageService.js           # kiểm tra room, emit message
│   └── DynamicEventService.js      # quản lý dynamic event
├── sockets/
│   └── SocketGateway.js            # connection handler, bind event
├── routes/
│   └── messageRoutes.js
└── eventStore.js                   # đọc/ghi events.json
```

---

## Kiểm thử

```bash
npm test
```
