# Socket.IO Dynamic Events Client

Client mẫu cho [socketio-server](../socketio-server), gồm CLI tương tác và helper gọi HTTP API có chữ ký HMAC.

## Cài đặt

```bash
cd socketio-client
npm install
```

## Kết nối Socket.IO có xác thực

Cấu hình key có permission `socket:connect`, được bind `clientIds: ["client-123"]` trên server, và đặt `clientId` tương ứng ở client:

```bash
export URL=http://localhost:3000
export SOCKET_KEY_ID=socket-client
export SOCKET_SECRET='<secret tương ứng trên server>'
export CLIENT_ID=client-123

npm start
```

Client tạo HMAC-SHA256 từ `keyId`, `clientId`, timestamp và nonce. Mỗi lần reconnect sẽ dùng timestamp và nonce mới. Khi kết nối thành công, server cho client vào room `user_client-123`.

CLI tự lắng nghe event `message` do HTTP API gửi tới room này.

## CLI tương tác

| Lệnh | Mô tả |
|------|-------|
| `/register <event> [meta-json]` | Đăng ký dynamic event |
| `/unregister <event>` | Hủy dynamic event |
| `/list` | Liệt kê event hiện có |
| `/use <event>` | Chọn event mặc định để gửi message |
| `/send <event> <message>` | Gửi message tới event cụ thể |
| `/help` | Hiện trợ giúp |
| `/quit` | Thoát |

Sau khi `/use <event>`, gõ nội dung rồi Enter để gửi tới event đó.

## Gọi HTTP API có xác thực

Dùng key có permission `message:emit`:

```bash
export URL=http://localhost:3000
export API_KEY_ID=backend-api
export API_SECRET='<secret tương ứng trên server>'

npm run emit-api -- client-123,client-456 '{"title":"Thông báo","content":"Xin chào"}'
```

Lệnh tự tính SHA-256 của raw JSON body và ký request bằng HMAC-SHA256. Kết quả cho biết client nào nhận được và client nào offline.

## Dùng trong code

### Socket.IO client

```js
const { EventsClient } = require('./src/client');

const client = new EventsClient(
  'http://localhost:3000',
  {},
  {
    keyId: 'socket-client',
    secret: process.env.SOCKET_SECRET,
    clientId: 'client-123',
  },
);

await client.connect();
client.on('message', (data) => console.log('API message:', data));

await client.register('chat', { desc: 'phong chat' });
client.on('chat', (message) => console.log(message));
client.emit('chat', { text: 'xin chao' });
```

### HTTP API client

```js
const { MessageApiClient } = require('./src/apiClient');

const api = new MessageApiClient('http://localhost:3000', {
  keyId: 'backend-api',
  secret: process.env.API_SECRET,
});

const result = await api.emitMessage(
  { title: 'Thông báo', content: 'Xin chào' },
  ['client-123', 'client-456'],
);
console.log(result);
```

Không đưa `SOCKET_SECRET` hoặc `API_SECRET` vào source code. Dùng HTTPS/WSS và secret manager ở production.
