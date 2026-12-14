# Socket.IO Dynamic Events Server

Socket.IO server hỗ trợ:

- đăng ký event động và lưu danh sách event vào JSON;
- room riêng cho từng client theo tên `user_<clientId>`;
- HTTP API gửi event `message` tới nhiều client;
- xác thực Socket.IO và HTTP API bằng cặp `keyId`/`secret` với HMAC-SHA256.

## Cài đặt

```bash
cd socketio-server
npm ci
```

## Cấu hình key pair

Server bắt buộc có biến môi trường `AUTH_KEY_PAIRS`. Mỗi key gồm:

- `keyId`: mã công khai để server tìm secret tương ứng;
- `secret`: khóa bí mật tối thiểu 32 bytes, không gửi qua mạng;
- `permissions`: một hoặc nhiều quyền `socket:connect`, `message:emit`;
- `clientIds`: các client ID mà key được phép đại diện; bắt buộc với key có quyền `socket:connect`.

Tạo hai secret ngẫu nhiên và cấu hình hai key riêng theo nguyên tắc ít quyền nhất:

```bash
SOCKET_SECRET="$(openssl rand -hex 32)"
API_SECRET="$(openssl rand -hex 32)"

export AUTH_KEY_PAIRS="$(printf '[{"keyId":"socket-client","secret":"%s","permissions":["socket:connect"],"clientIds":["client-123"]},{"keyId":"spring-integrator","secret":"%s","permissions":["message:emit"]}]' "$SOCKET_SECRET" "$API_SECRET")"
```

Giữ lại `SOCKET_SECRET` để cấu hình client và `API_SECRET` để cấu hình service gọi HTTP API. Không commit secret vào Git.

Các biến môi trường:

| Biến | Mặc định | Mô tả |
|------|----------|-------|
| `AUTH_KEY_PAIRS` | bắt buộc | JSON array chứa các key pair |
| `AUTH_MAX_CLOCK_SKEW_MS` | `300000` | Sai lệch timestamp tối đa, từ 1 giây đến 1 giờ |
| `PORT` | `3000` | Cổng HTTP và Socket.IO |
| `EVENTS_FILE` | `./data/events.json` | File lưu dynamic event |

Khởi động trong cùng terminal đã export biến môi trường:

```bash
npm start
```

Server từ chối khởi động nếu thiếu key, secret ngắn hơn 32 bytes, permission không hợp lệ hoặc socket key chưa bind `clientIds`.

## Xác thực Socket.IO

Client gửi các trường sau trong `handshake.auth`:

```text
keyId, clientId, timestamp, nonce, signature
```

Canonical payload để ký:

```js
JSON.stringify([
  'socket.connect',
  keyId,
  clientId,
  timestamp,
  nonce,
]);
```

Chữ ký:

```js
crypto.createHmac('sha256', secret).update(canonicalPayload).digest('hex');
```

- `timestamp` là Unix time milliseconds dạng chuỗi.
- `nonce` là giá trị ngẫu nhiên dùng một lần, gồm 16–128 ký tự chữ, số, `_` hoặc `-`.
- Key phải có permission `socket:connect`, đồng thời `clientId` phải nằm trong `clientIds` của key đó.
- Sau khi xác thực, server cho socket vào room `user_<clientId>`. Việc bind key với `clientIds` ngăn client đổi ID để vào room của người khác.
- Client bị từ chối với `connect_error: Unauthorized` nếu xác thực thất bại.

Project [`socketio-client`](../socketio-client) đã tự tạo chữ ký mới cho cả connect và reconnect.

## Gửi message bằng HTTP API

### Endpoint

```http
POST /api/messages/emit
Content-Type: application/json
```

Body:

```json
{
  "data": {"title": "Thông báo", "content": "Xin chào"},
  "clientIds": ["client-123", "client-456"]
}
```

HTTP headers xác thực:

```text
x-api-key: <keyId>
x-timestamp: <Unix milliseconds>
x-nonce: <random nonce>
x-signature: <HMAC-SHA256 hex>
```

Canonical payload HTTP:

```js
const bodyHash = sha256(rawRequestBody).digest('hex');
const canonicalPayload = JSON.stringify([
  'http.request',
  keyId,
  method.toUpperCase(),
  requestPath,
  timestamp,
  nonce,
  bodyHash,
]);
```

`requestPath` phải khớp chính xác URL request, ví dụ `/api/messages/emit`. Chữ ký phải được tính trên đúng chuỗi body được gửi đi, không stringify JSON lại sau khi ký. Key phải có permission `message:emit`.

Có thể gọi bằng helper trong project client:

```bash
cd ../socketio-client
URL=http://localhost:3000 \
API_KEY_ID=spring-integrator \
API_SECRET="$API_SECRET" \
npm run emit-api -- client-123,client-456 '{"title":"Thông báo","content":"Xin chào"}'
```

Controller xử lý từng client:

1. Tạo room `user_<clientId>`.
2. Kiểm tra room có socket đang kết nối.
3. Emit event `message` với payload đúng bằng `data` nếu room tồn tại.
4. Trả client không có room trong danh sách `offline`.

Response mẫu:

```json
{
  "ok": true,
  "event": "message",
  "requestedClientCount": 2,
  "uniqueClientCount": 2,
  "delivered": [
    {"clientId": "client-123", "room": "user_client-123", "socketCount": 1}
  ],
  "offline": [
    {"clientId": "client-456", "room": "user_client-456"}
  ]
}
```

`clientIds` nhận chuỗi không rỗng hoặc số hữu hạn, tối đa 1000 phần tử. ID trùng chỉ được emit một lần. Prefix `user_` được dành riêng cho user room.

## Chống replay

Server chỉ chấp nhận timestamp trong khoảng `AUTH_MAX_CLOCK_SKEW_MS` và mỗi cặp `keyId`/`nonce` chỉ được dùng một lần. Nonce hiện được lưu trong bộ nhớ của một process. Khi chạy nhiều instance, cần thay nonce store bằng Redis hoặc kho dùng chung.

HMAC xác thực request nhưng không mã hóa nội dung. Dùng HTTPS/WSS ở production và lưu secret trong secret manager hoặc vault.

## Dynamic events

| Event | Payload | Mô tả |
|-------|---------|-------|
| `events:register` | `{ name, meta? }` | Đăng ký event và lưu vào JSON |
| `events:unregister` | `{ name }` | Hủy event |
| `events:list` | – | Lấy danh sách event bằng ack callback |

Dynamic event không được bắt đầu bằng `user_`. Khi restart, server nạp lại danh sách từ `data/events.json`.

Health check `GET /health` không yêu cầu xác thực.

## Cấu trúc code

Code dùng mô hình hybrid:

- class cho application lifecycle, controller, service, Socket.IO gateway, authenticator và store;
- function cho route, middleware và utility thuần.

```text
src/
├── application.js                 # composition root và lifecycle
├── auth/hmacAuth.js               # HmacAuthenticator
├── controllers/messageController.js
├── services/
│   ├── MessageService.js          # kiểm tra room và emit
│   └── DynamicEventService.js
├── sockets/SocketGateway.js       # connection và socket handlers
├── middleware/
├── routes/
└── index.js                       # entrypoint + graceful shutdown
```

## Build không cần `node_modules` ở runtime

```bash
npm ci
npm test
npm run build
```

esbuild bundle source cùng toàn bộ runtime dependencies vào:

```text
dist/server.js
dist/server.js.map
```

Container chỉ chạy `node dist/server.js`; không chạy `npm install` và không cần mount `node_modules`. Hai native accelerator tùy chọn của `ws` (`bufferutil`, `utf-8-validate`) không bắt buộc; Socket.IO tự dùng implementation JavaScript khi chúng không tồn tại.

Nếu thêm dependency mới có native addon hoặc đọc file asset tại runtime, cần kiểm tra lại bundle trên đúng image Node đích.

## Tạo gói triển khai offline

```bash
npm run package:offline
```

Kết quả:

```text
release/socketio-dynamic-events-1.0.0.tgz
release/socketio-dynamic-events-1.0.0.tgz.sha256
```

Gói `.tgz` chỉ chứa:

```text
socketio-dynamic-events-1.0.0/
├── dist/server.js
├── dist/server.js.map
├── docker-compose.yml
├── .env.example
└── manifest.json
```

Xác minh và giải nén tại server không có internet:

```bash
cd release
shasum -a 256 -c socketio-dynamic-events-1.0.0.tgz.sha256
tar -xzf socketio-dynamic-events-1.0.0.tgz
cd socketio-dynamic-events-1.0.0
```

## Chuẩn bị image Node cho cluster offline

Nếu cluster đã có `node:20-alpine`, đặt `PULL_POLICY=never`. Nếu chưa có, tải ở máy có internet rồi chuyển file image:

```bash
# Máy có internet
docker pull node:20-alpine
docker save -o node-20-alpine.tar node:20-alpine

# Server offline
docker load -i node-20-alpine.tar
docker image inspect node:20-alpine >/dev/null
```

Có thể thay `NODE_IMAGE` bằng image Node trong registry nội bộ.

## Triển khai DEV, SIT và PROD bằng image chung

Tạo file môi trường riêng, không commit secret:

```text
.env.dev
.env.sit
.env.prod
```

Mỗi file phải có `SOCKET_PORT` và `DATA_DIR` riêng. Ví dụ DEV:

```dotenv
NODE_IMAGE=node:20-alpine
PULL_POLICY=never
APP_ENV=dev
SOCKET_PORT=3000
DIST_DIR=./dist
DATA_DIR=./runtime/dev/data
CORS_ORIGINS=https://dev.example.com
AUTH_KEY_PAIRS=[...]
```

Tạo secret
openssl rand -hex 32

Khởi động từng môi trường với Compose project riêng:

```bash
mkdir -p runtime/dev/data runtime/sit/data runtime/prod/data

docker compose -p socket-dev  --env-file .env.dev  up -d
docker compose -p socket-sit  --env-file .env.sit  up -d
docker compose -p socket-prod --env-file .env.prod up -d
```

Compose chỉ chạy image Node có sẵn và bind-mount `dist` read-only:

```yaml
image: ${NODE_IMAGE:-node:20-alpine}
command: ["node", "--enable-source-maps", "dist/server.js"]
volumes:
  - ${DIST_DIR:-./dist}:/app/dist:ro
  - ${DATA_DIR:-./runtime/dev/data}:/app/data
```

`.env` được Compose inject thành environment variables, không cần mount vào container. Log được ghi ra stdout/stderr và Docker tự rotate theo `max-size`/`max-file`:

```bash
docker compose -p socket-dev --env-file .env.dev logs -f socket-server
```

Nếu cả máy build cũng không có internet, nên dùng npm registry nội bộ (Nexus, Artifactory hoặc Verdaccio) hoặc chuẩn bị npm cache trước và chạy `npm ci --offline`. Không copy `node_modules` từ macOS/Windows sang Linux.

## Kiểm thử

```bash
npm test
npm run build
```
