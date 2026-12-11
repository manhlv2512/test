# Đặc tả CIC Gateway API

## 1. Mục tiêu

Xây dựng một REST API trung gian bằng **Node.js 20** và **Express** để:

- Xác thực client gọi vào bằng một cặp API key.
- Đăng nhập CIC và quản lý Bearer token nội bộ.
- Gọi API tra cứu CIC realtime.
- Gọi API tải file CIC.
- Chuẩn hóa validation, timeout, lỗi và logging.
- Không để lộ tài khoản CIC, Bearer token hoặc secret cho client.

Các upstream API được lấy từ [`Api_Spec.md`](./Api_Spec.md):

1. `POST /csi/authentication/v1/GetToken`
2. `POST /csi/cic-gw/v1/get-sr-realtime`
3. `POST /csi/cic-gw/v1/download-file`

## 2. Phạm vi và giả định

- Thuật ngữ **key pair** trong tài liệu này được hiểu là cặp `API key` và `API secret`, không phải cặp khóa RSA public/private.
- Client gửi cặp key qua hai header `x-api-key` và `x-api-secret` trên kết nối HTTPS.
- API đăng nhập CIC chỉ được service gọi nội bộ. Service không cung cấp endpoint trả CIC token ra ngoài.
- Toàn bộ thông tin phục vụ login, tra cứu realtime và download đều lấy từ environment config. Client chỉ gửi trong body: `TenKH`, `CCCD_HoChieu`, `LoaiGT`, `MaSP` (query) và `YcIDs` (download). Client không được ghi đè bất kỳ giá trị cấu hình nào.
- `TransID` là giá trị riêng cho từng giao dịch nên không thể là hằng số env. Service tự sinh `TransID` = `CIC_TRANS_ID_PREFIX` + UUID không dấu gạch ngang, và trả lại cho client trong response.
- Service không lưu dữ liệu vào database và không cache kết quả tra cứu hoặc file tải về.
- Response của upstream chưa được mô tả trong `Api_Spec.md`. Service phải giữ nguyên dữ liệu nghiệp vụ trong trường `data`; riêng vị trí trường token được cấu hình bằng biến môi trường.
- Mọi tài khoản, mật khẩu và secret phải lấy từ environment hoặc secret manager. Không sao chép credential đang có trong `Api_Spec.md` vào source code, test, image hoặc log.

## 3. Công nghệ

- Node.js 20 LTS.
- Express 5.x.
- ECMAScript modules (`"type": "module"`).
- Native `fetch`/Undici của Node.js 20 để gọi upstream.
- Zod để validate request và environment.
- Logger JSON-lines nội bộ (stdout), chỉ ghi các field được chỉ định rõ.
- Helmet cho HTTP security headers.
- `express-rate-limit` để giới hạn request.
- `node:test`, `tsx` và mock CIC server HTTP cục bộ cho test.
- TypeScript, đóng gói bằng esbuild thành một file `dist/server.js`.

Các phiên bản dependency phải được khóa trong `package-lock.json`.

## 4. Kiến trúc

```text
Client
  │
  │ x-api-key + x-api-secret
  ▼
Express API
  ├── Request ID middleware
  ├── Security/rate-limit middleware
  ├── Key-pair authentication middleware
  ├── Request validation
  ├── CIC routes
  │     ├── Query service
  │     └── Download service
  ├── CIC client
  │     ├── Token manager
  │     ├── Login API
  │     ├── Query API
  │     └── Download API
  └── Central error handler
          │
          ▼
      CIC upstream
```

### Thành phần chính

- **Config**: đọc và validate toàn bộ environment ngay khi khởi động.
- **Inbound authenticator**: kiểm tra `x-api-key` và `x-api-secret`.
- **Token manager**: lấy, cache, làm mới và vô hiệu hóa CIC token.
- **CIC client**: gọi ba API trong `Api_Spec.md`, áp dụng timeout và chuẩn hóa lỗi.
- **Schemas**: validate request body và loại bỏ payload không hợp lệ trước khi gọi CIC.
- **Routes**: cung cấp API tra cứu và tải file cho client.
- **Error handler**: trả một error contract thống nhất và không lộ thông tin nội bộ.

## 5. Xác thực client bằng key pair

### Header bắt buộc

```http
x-api-key: <key>
x-api-secret: <secret>
```

### Quy tắc

1. Áp dụng xác thực cho tất cả endpoint `/api/v1/cic/*`.
2. `GET /health` không yêu cầu xác thực.
3. Thiếu, rỗng, sai hoặc gửi lặp một trong hai header phải trả HTTP `401` và không được gọi upstream.
4. Key và secret hợp lệ lấy từ `INBOUND_API_KEY` và `INBOUND_API_SECRET`.
5. Service phải fail fast khi một trong hai biến cấu hình bị thiếu hoặc rỗng.
6. So sánh giá trị bằng `crypto.timingSafeEqual`. Trước khi so sánh, băm cả giá trị nhận được và giá trị cấu hình bằng SHA-256 để hai buffer luôn cùng độ dài.
7. Không ghi hai header này vào access log, application log hoặc error response.
8. Chỉ triển khai service sau HTTPS. Nếu TLS kết thúc tại reverse proxy/load balancer, proxy phải xóa các header key pair do nguồn không tin cậy chèn vào trước khi gắn header đã xác thực.

Response khi không hợp lệ:

```json
{
  "requestId": "01J...",
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid or missing API credentials"
  }
}
```

## 6. Request ID

- Client có thể gửi `x-request-id` theo pattern `^[A-Za-z0-9_-]{1,64}$`.
- Nếu header thiếu hoặc không hợp lệ, service tự sinh UUID.
- Service trả lại `x-request-id` trong mọi response.
- JSON response thông thường phải chứa cùng giá trị trong trường `requestId`.
- Request ID được dùng để liên kết access log, application log và upstream call.

## 7. Public API

Base path:

```text
/api/v1/cic
```

### 7.1 Health check

```http
GET /health
```

Không yêu cầu key pair và không gọi CIC upstream.

Response `200`:

```json
{
  "status": "ok",
  "requestId": "01J..."
}
```

Health check chỉ xác nhận process đang chạy và cấu hình đã load thành công. Sự cố tạm thời của CIC không được làm process bị đánh dấu chết.

### 7.2 Tra cứu CIC realtime

```http
POST /api/v1/cic/query
Content-Type: application/json
x-api-key: <key>
x-api-secret: <secret>
```

#### Request

Client chỉ gửi 4 trường sau:

```json
{
  "TenKH": "Nguyễn Văn 305",
  "CCCD_HoChieu": "010000000305",
  "LoaiGT": 1,
  "MaSP": "S11T"
}
```

#### Validation

| Field | Bắt buộc | Quy tắc |
|---|---:|---|
| `TenKH` | Có | String sau trim từ 1–255 ký tự, hỗ trợ Unicode, không chứa control character |
| `CCCD_HoChieu` | Có | String sau trim từ 1–100 ký tự, không chứa control character |
| `LoaiGT` | Có | Integer dương |
| `MaSP` | Có | Chỉ nhận `S11T` hoặc `R11T` |

Schema phải reject mọi unknown field (HTTP `400`), kể cả `TransID`, `Info`, `USER_CREATE`, `CheckInHouse`, `MucDich`, `MaxEffectiveDays`, để client không ghi đè được cấu hình server.

#### Nguồn giá trị của payload upstream

| Upstream field | Nguồn |
|---|---|
| `TransID` | Service tự sinh: `CIC_TRANS_ID_PREFIX` + UUID không dấu gạch ngang |
| `Info.API_SOURCEAPPID` | env `CIC_SOURCE_APP_ID` |
| `Data.USER_CREATE` | env `CIC_USER_CREATE` |
| `Data.USER_APPROVAL` | env `CIC_USER_APPROVAL` |
| `Data.CheckInHouse` | env `CIC_CHECK_IN_HOUSE` |
| `Data.MaSP` | body `MaSP` |
| `Data.CCCD_HoChieu` | body `CCCD_HoChieu` |
| `Data.MSDN_QDTL_GPDT` | env `CIC_MSDN_QDTL_GPDT` (mặc định chuỗi rỗng) |
| `Data.TenKH` | body `TenKH` |
| `Data.MucDich` | env `CIC_MUC_DICH` |
| `Data.LoaiGT` | body `LoaiGT` |
| `Data.MaxEffectiveDays` | env `CIC_MAX_EFFECTIVE_DAYS` |

Service gọi:

```http
POST {CIC_BASE_URL}{CIC_QUERY_PATH}
Authorization: Bearer <cic-token>
Content-Type: application/json
```

Payload upstream:

```json
{
  "TransID": "a1b2c3d4e5f64788990011223344aabb",
  "Info": {
    "API_SOURCEAPPID": "<CIC_SOURCE_APP_ID>"
  },
  "Data": {
    "USER_CREATE": "<CIC_USER_CREATE>",
    "USER_APPROVAL": "<CIC_USER_APPROVAL>",
    "CheckInHouse": 0,
    "MaSP": "S11T",
    "CCCD_HoChieu": "010000000305",
    "MSDN_QDTL_GPDT": "",
    "TenKH": "Nguyễn Văn 305",
    "MucDich": 1,
    "LoaiGT": 1,
    "MaxEffectiveDays": 30
  }
}
```

#### Response thành công

Nếu CIC trả JSON hợp lệ với status `2xx`, gateway trả HTTP `200`:

```json
{
  "requestId": "01J...",
  "transId": "a1b2c3d4e5f64788990011223344aabb",
  "data": {}
}
```

`data` chứa nguyên payload JSON nghiệp vụ do CIC trả về. Gateway không đổi tên hoặc loại bỏ field bên trong `data`.

### 7.2a Tra cứu nhiều chủ thể (batch)

Một bộ hồ sơ có nhiều chủ thể (người vay chính, đồng vay, người liên quan). Một khách hàng có thể có nhiều giấy tờ tùy thân và mỗi giấy tờ cần tra cứu nhiều sản phẩm. Request gửi danh sách phẳng các chủ thể và danh sách sản phẩm; số lần gọi CIC = số chủ thể × số sản phẩm.

```http
POST /api/v1/cic/query-batch
Content-Type: application/json
x-api-key: <key>
x-api-secret: <secret>
```

#### Request

Mỗi phần tử trong `subjects` là **một giấy tờ**. Khách hàng có hai giấy tờ thì xuất hiện hai lần.

```json
{
  "subjects": [
    { "idCard": "001201001234", "docType": 1, "fullName": "Nguyễn Văn A" },
    { "idCard": "B1234567", "docType": 2, "fullName": "Nguyễn Văn A" },
    { "idCard": "001201005678", "docType": 1, "fullName": "Trần Thị B" }
  ],
  "productTypes": ["S11T", "R11T"]
}
```

| Field | Bắt buộc | Quy tắc | Upstream |
|---|---:|---|---|
| `subjects` | Có | Array 1–50 phần tử, không trùng `(docType, idCard)` | |
| `subjects[].idCard` | Có | String sau trim 1–100 ký tự, không có control character | `CCCD_HoChieu` |
| `subjects[].docType` | Có | Integer dương | `LoaiGT` |
| `subjects[].fullName` | Có | String sau trim 1–255 ký tự, hỗ trợ Unicode | `TenKH` |
| `productTypes` | Có | Array không rỗng, không trùng, giá trị `S11T` hoặc `R11T` | `MaSP` |

- Schema reject unknown field ở mọi cấp, kể cả `TransID` và `role`.
- Tổng số lần gọi (`subjects × productTypes`) không được vượt `CIC_BATCH_MAX_REQUESTS`. Nếu vượt, trả `400 VALIDATION_ERROR` và không gọi CIC.
- Mỗi lần gọi tạo payload giống API query đơn (mục 7.2), có `TransID` riêng; các giá trị còn lại lấy từ env.

#### Xử lý song song

- Toàn bộ lần gọi chạy bằng `Promise.all`; số lần gọi đồng thời tối đa là `CIC_BATCH_CONCURRENCY` để không làm quá tải CIC.
- Các lần gọi dùng chung một token và chỉ phát sinh một lần login (single-flight).
- Một lần gọi lỗi không làm hỏng cả batch. Lỗi được ghi vào đúng item, các item còn lại vẫn trả kết quả.
- Không retry tự động ngoài cơ chế login lại một lần khi CIC trả `401`/`403`.
- Khi client ngắt kết nối, mọi lần gọi đang chạy bị hủy.

#### Response

HTTP `200` khi batch hợp lệ và đã được thực thi, kể cả khi một số item lỗi. Client phải kiểm tra `summary.failed` và `status` từng item.

```json
{
  "requestId": "01J...",
  "summary": { "subjects": 3, "requests": 6, "success": 5, "failed": 1 },
  "subjects": [
    {
      "index": 0,
      "idCard": "001201001234",
      "docType": 1,
      "fullName": "Nguyễn Văn A",
      "results": [
        { "productType": "S11T", "status": "SUCCESS", "transId": "a1b2...", "data": {} },
        {
          "productType": "R11T",
          "status": "FAILED",
          "error": { "code": "CIC_TIMEOUT", "message": "CIC request timed out" }
        }
      ]
    }
  ]
}
```

- `subjects` giữ đúng thứ tự request; `results` theo thứ tự `productTypes` của request.
- `data` là payload CIC giữ nguyên. `error.code` dùng cùng bảng mã lỗi ở mục 10.
- Không log `fullName` hoặc `idCard`; log chỉ ghi `summary` của batch.

### 7.3 Tải file CIC

```http
POST /api/v1/cic/download
Content-Type: application/json
x-api-key: <key>
x-api-secret: <secret>
```

#### Request

Client chỉ gửi `YcIDs`:

```json
{
  "YcIDs": [
    "TPB260616.0014.R11T"
  ]
}
```

#### Validation

| Field | Bắt buộc | Quy tắc |
|---|---:|---|
| `YcIDs` | Có | Array từ 1–100 phần tử |
| `YcIDs[]` | Có | String sau trim từ 1–100 ký tự, không chứa control character, không trùng lặp |

Schema phải reject mọi unknown field, kể cả `Info`, `KenhTraCuu`, `UserAction`.

#### Nguồn giá trị của payload upstream

| Upstream field | Nguồn |
|---|---|
| `Info.API_SOURCEAPPID` | env `CIC_SOURCE_APP_ID` |
| `Data.KenhTraCuu` | env `CIC_QUERY_CHANNEL` |
| `Data.YcIDs` | body `YcIDs` |
| `Data.UserAction` | env `CIC_DOWNLOAD_USER_ACTION` |

Service gọi:

```http
POST {CIC_BASE_URL}{CIC_DOWNLOAD_PATH}
Authorization: Bearer <cic-token>
Content-Type: application/json
```

Payload upstream:

```json
{
  "Info": {
    "API_SOURCEAPPID": "<CIC_SOURCE_APP_ID>"
  },
  "Data": {
    "KenhTraCuu": "CIC_RT",
    "YcIDs": [
      "TPB260616.0014.R11T"
    ],
    "UserAction": "1"
  }
}
```

#### Response thành công

Do `Api_Spec.md` chưa mô tả kiểu response, gateway xử lý theo `Content-Type`:

- Nếu upstream trả JSON: trả HTTP `200` với `{ "requestId": "...", "data": <upstream-json> }`.
- Nếu upstream trả file/binary: stream body về client, giữ `Content-Type`, `Content-Length` nếu có và tên file an toàn từ `Content-Disposition`; thêm header `x-request-id`.
- Không buffer toàn bộ binary file trong memory.
- Loại bỏ các response header hop-by-hop và mọi cookie/header nội bộ của upstream.

## 8. CIC login và token manager

### Login request

Token manager gọi:

```http
POST {CIC_BASE_URL}/csi/authentication/v1/GetToken
Content-Type: application/json
```

```json
{
  "Username": "<CIC_USERNAME>",
  "Password": "<CIC_PASSWORD>"
}
```

`Username` và `Password` hoàn toàn lấy từ env `CIC_USERNAME`, `CIC_PASSWORD`. Login không nhận bất kỳ dữ liệu nào từ client.

### Token extraction

`Api_Spec.md` chưa cung cấp login response. Vì vậy:

- `CIC_TOKEN_JSON_PATH` là cấu hình bắt buộc, ví dụ `Data.Token` hoặc `access_token`.
- `CIC_TOKEN_EXPIRES_IN_JSON_PATH` là cấu hình tùy chọn trỏ tới thời gian sống tính bằng giây.
- Nếu không có expiry trong response, dùng `CIC_TOKEN_TTL_SECONDS`.
- Thiếu token, token không phải string hoặc token rỗng phải được coi là `CIC_INVALID_TOKEN_RESPONSE`.
- Không hỗ trợ dò token bằng nhiều tên field phỏng đoán vì có thể lấy nhầm dữ liệu.

Trước khi triển khai vào môi trường thật, phải xác nhận response thực tế của `GetToken` và đặt đúng JSON path.

### Cache và refresh

1. Cache token trong memory của từng process.
2. Không trả token qua public API và không ghi token vào log.
3. Dùng lại token khi còn hạn trên 30 giây.
4. Chỉ cho phép một login request đang chạy tại một thời điểm. Các request đồng thời phải chờ cùng một Promise để tránh token stampede.
5. Nếu query/download nhận `401` hoặc `403` từ CIC, xóa token, login lại và replay request đúng **một lần**.
6. Nếu lần replay vẫn nhận `401`/`403`, trả `502 CIC_AUTH_FAILED`.
7. Không tự retry query/download khi timeout, mất kết nối, `429` hoặc `5xx`, nhằm tránh tạo yêu cầu nghiệp vụ trùng lặp.

## 9. Timeout và hủy request

- Mọi upstream call phải dùng `AbortController`.
- Login dùng `CIC_LOGIN_TIMEOUT_MS`.
- Query dùng `CIC_QUERY_TIMEOUT_MS`.
- Download dùng `CIC_DOWNLOAD_TIMEOUT_MS`.
- Khi client ngắt kết nối, service phải abort upstream request nếu không còn consumer.
- Timeout trả HTTP `504` với code `CIC_TIMEOUT`.
- Download phải giới hạn thời gian chờ header và tổng thời gian stream theo cấu hình phù hợp với kích thước file thực tế.

## 10. Error contract

Mọi lỗi JSON có cấu trúc:

```json
{
  "requestId": "01J...",
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request body is invalid",
    "details": [
      {
        "field": "MaSP",
        "message": "Expected S11T or R11T"
      }
    ]
  }
}
```

`details` chỉ xuất hiện với lỗi input an toàn. Không trả stack trace, URL nội bộ, credential, token hoặc raw upstream error không được kiểm soát.

| Trường hợp | HTTP | Error code |
|---|---:|---|
| JSON sai cú pháp hoặc validation thất bại | 400 | `VALIDATION_ERROR` |
| Key pair thiếu/sai/lặp | 401 | `UNAUTHORIZED` |
| Content-Type không phải `application/json` | 415 | `UNSUPPORTED_MEDIA_TYPE` |
| Body vượt giới hạn | 413 | `PAYLOAD_TOO_LARGE` |
| CIC từ chối payload với `400`/`422` | 422 | `CIC_REQUEST_REJECTED` |
| Vượt rate limit | 429 | `RATE_LIMITED` |
| Login response không có token hợp lệ | 502 | `CIC_INVALID_TOKEN_RESPONSE` |
| CIC vẫn trả `401`/`403` sau refresh | 502 | `CIC_AUTH_FAILED` |
| CIC trả response sai định dạng | 502 | `CIC_INVALID_RESPONSE` |
| CIC trả `5xx`, lỗi DNS/TLS/kết nối | 502 | `CIC_UPSTREAM_ERROR` |
| CIC trả `429` | 503 | `CIC_UNAVAILABLE` |
| Upstream timeout | 504 | `CIC_TIMEOUT` |
| Lỗi không dự kiến | 500 | `INTERNAL_ERROR` |

Với lỗi `400`/`422` từ CIC, gateway trả `422 CIC_REQUEST_REJECTED` với thông báo cố định và không chuyển tiếp nội dung lỗi của CIC.

## 11. Cấu hình environment

| Biến | Bắt buộc | Mặc định | Mô tả |
|---|---:|---|---|
| `NODE_ENV` | Không | `development` | Môi trường chạy |
| `HOST` | Không | `0.0.0.0` | Địa chỉ listen |
| `PORT` | Không | `3000` | Cổng listen, 1–65535 |
| `TRUST_PROXY` | Không | `false` | Chỉ bật khi chạy sau proxy tin cậy |
| `INBOUND_API_KEY` | Có | — | API key gọi gateway |
| `INBOUND_API_SECRET` | Có | — | API secret gọi gateway |
| `CIC_BASE_URL` | Có | — | Base URL CIC, bắt buộc HTTPS |
| `CIC_LOGIN_PATH` | Không | `/csi/authentication/v1/GetToken` | Login path |
| `CIC_USERNAME` | Có | — | Login: `Username` |
| `CIC_PASSWORD` | Có | — | Login: `Password` |
| `CIC_TOKEN_JSON_PATH` | Có | — | JSON path lấy token từ login response |
| `CIC_TOKEN_EXPIRES_IN_JSON_PATH` | Không | — | JSON path lấy TTL từ login response |
| `CIC_TOKEN_TTL_SECONDS` | Không | `300` | TTL fallback, tối thiểu 60 giây |
| `CIC_LOGIN_TIMEOUT_MS` | Không | `10000` | Login timeout |
| `CIC_SOURCE_APP_ID` | Có | — | `Info.API_SOURCEAPPID` (query và download) |
| `CIC_QUERY_PATH` | Không | `/csi/cic-gw/v1/get-sr-realtime` | Query path |
| `CIC_TRANS_ID_PREFIX` | Không | rỗng | Tiền tố cho `TransID` tự sinh, tối đa 40 ký tự `[A-Za-z0-9_-]` |
| `CIC_USER_CREATE` | Có | — | Query: `Data.USER_CREATE` |
| `CIC_USER_APPROVAL` | Có | — | Query: `Data.USER_APPROVAL` |
| `CIC_CHECK_IN_HOUSE` | Không | `0` | Query: `Data.CheckInHouse`, chỉ `0` hoặc `1` |
| `CIC_MSDN_QDTL_GPDT` | Không | rỗng | Query: `Data.MSDN_QDTL_GPDT` |
| `CIC_MUC_DICH` | Không | `1` | Query: `Data.MucDich`, integer dương |
| `CIC_MAX_EFFECTIVE_DAYS` | Không | `30` | Query: `Data.MaxEffectiveDays`, 1–365 |
| `CIC_QUERY_TIMEOUT_MS` | Không | `30000` | Query timeout (áp dụng cho từng lần gọi, kể cả trong batch) |
| `CIC_BATCH_MAX_REQUESTS` | Không | `40` | Batch: số lần gọi CIC tối đa mỗi request, 2–500 |
| `CIC_BATCH_CONCURRENCY` | Không | `5` | Batch: số lần gọi CIC chạy đồng thời, 1–50 |
| `CIC_DOWNLOAD_PATH` | Không | `/csi/cic-gw/v1/download-file` | Download path |
| `CIC_QUERY_CHANNEL` | Không | `CIC_RT` | Download: `Data.KenhTraCuu` |
| `CIC_DOWNLOAD_USER_ACTION` | Không | `1` | Download: `Data.UserAction` |
| `CIC_DOWNLOAD_TIMEOUT_MS` | Không | `120000` | Download timeout |
| `JSON_BODY_LIMIT` | Không | `256kb` | Giới hạn JSON request body |
| `RATE_LIMIT_WINDOW_MS` | Không | `60000` | Cửa sổ rate limit |
| `RATE_LIMIT_MAX` | Không | `60` | Số request tối đa/key/cửa sổ |
| `LOG_LEVEL` | Không | `info` | Mức log |

Yêu cầu cấu hình:

- Khi khởi động, service nạp file `.env` trong thư mục làm việc hiện tại (`process.loadEnvFile`, cần Node >= 20.12). **Nếu không có `.env` (hoặc không phải file thường), process in lỗi `Missing .env file at <path>. Create it with: cp .env.template .env` và thoát với exit code 1.**
- Biến đã có sẵn trong môi trường thật được ưu tiên hơn giá trị trong `.env`.
- `SKIP_ENV_FILE=true` bỏ qua bước nạp/kiểm tra file. Chỉ hai file compose đặt biến này, vì compose đã truyền cùng các biến qua `env_file`.
- Config được parse một lần khi startup và được đóng băng.
- Sai URL, JSON path, số nguyên hoặc range phải làm process thoát với exit code khác `0`.
- Không có giá trị mặc định cho credential.
- `.env.template` chỉ chứa placeholder, tuyệt đối không chứa secret thật.
- TLS certificate của CIC phải được xác thực. Không cho phép `NODE_TLS_REJECT_UNAUTHORIZED=0` trong bất kỳ môi trường nào.

## 12. Logging và dữ liệu nhạy cảm

Log ở dạng JSON và tối thiểu có:

```json
{
  "level": "info",
  "time": "2026-01-01T00:00:00.000Z",
  "requestId": "01J...",
  "method": "POST",
  "route": "/api/v1/cic/query",
  "statusCode": 200,
  "durationMs": 152,
  "upstreamOperation": "query"
}
```

Quy tắc:

- Redact `x-api-key`, `x-api-secret`, `Authorization`, CIC username/password và token ở mọi cấp log.
- Không log nguyên request/response body trong production.
- Không log `TenKH`, `CCCD_HoChieu` hoặc nội dung file.
- Có thể log `TransID`, số lượng `YcIDs`, upstream status và duration để vận hành.
- Lỗi phải có `requestId` và error code, nhưng không có stack trace ở response.
- Stack trace chỉ ghi nội bộ cho lỗi không dự kiến và vẫn phải qua redaction.

## 13. Security

- Dùng `helmet()` và tắt header `x-powered-by`.
- Chỉ nhận `Content-Type: application/json` cho query/download (khác thì `415`).
- CORS tắt mặc định; nếu cần bật thì dùng allowlist origin cụ thể.
- Rate limit áp dụng theo IP, chạy trước bước xác thực để chặn dò key.
- Không cho phép open redirect hoặc URL upstream do client truyền vào.
- Chỉ gọi các path CIC được cấu hình; client không được chọn method/path tùy ý.
- Chuẩn hóa `Content-Disposition` trước khi trả file để ngăn header injection/path traversal.
- Không cache response có dữ liệu CIC tại reverse proxy; đặt `Cache-Control: no-store`.
- Thực hiện graceful shutdown: ngừng nhận request mới, chờ request đang chạy trong thời gian cấu hình rồi đóng process.

## 14. Cấu trúc source

```text
cic/
├── Api_Spec.md
├── spec.md
├── README.md
├── openapi.yaml
├── package.json
├── tsconfig.json
├── build.mjs                  # esbuild -> dist/server.js (single file)
├── .env.template              # copy to .env on every environment
├── docker-compose.yml         # one file for every environment
├── scripts/
│   ├── package.sh             # build offline release package (tar.gz)
│   └── run.sh                 # runs on the VM: load image, up/down/logs/status
├── src/
│   ├── index.ts               # load config, listen, graceful shutdown
│   ├── app.ts                 # Express app: global middleware, routes, error handling
│   ├── config/
│   │   └── index.ts           # env parsing/validation (fail fast)
│   ├── routes/
│   │   ├── index.ts           # /health + mounts each domain router (rate limit, auth, JSON)
│   │   └── CSI/index.ts       # /query, /query-batch, /download
│   ├── controllers/
│   │   └── CSI/index.ts       # class CSIController: validate -> service -> response
│   ├── services/
│   │   └── CSI/
│   │       ├── CicClient.ts   # query / download, replay once on 401/403
│   │       ├── TokenManager.ts# login, cache, single-flight refresh
│   │       └── batch.ts       # Promise.all + concurrency limiter
│   ├── schemas/
│   │   └── CSI/index.ts       # request validation (strict)
│   ├── middleware/            # one file per middleware + index.ts barrel
│   │   ├── requestId.ts  noStore.ts  accessLog.ts  rateLimiter.ts
│   │   ├── authenticate.ts  requireJson.ts  notFound.ts  errorHandler.ts
│   └── utils/
│       ├── errors.ts  logger.ts  http.ts  upstream.ts
└── test/                      # node:test + local mock CIC server
```

Mỗi nghiệp vụ có một thư mục con cùng tên (hiện là `CSI`) trong `routes/`, `controllers/`, `services/` và `schemas/`. Thêm nghiệp vụ mới bằng cách tạo thư mục tương ứng rồi mount router trong `routes/index.ts`. Controller là class (`controllers/CSI/index.ts`), route chỉ gắn handler của class vào đường dẫn.

`createApp()` không gọi `listen()` nên test có thể chạy độc lập. `index.ts` chịu trách nhiệm load config, `listen()` và xử lý signal shutdown.

## 14a. Build và triển khai

Môi trường UAT/PROD là máy ảo RedHat 7.9, **không có internet**, chạy Node 20 bằng Docker image đã nạp sẵn (`docker load`). Vì chạy trong container nên glibc 2.17 của host không ảnh hưởng đến Node.

- `npm run build` bundle toàn bộ source và dependency thành `dist/server.js` (chạy độc lập).
- `scripts/package.sh` tạo `release/cic-gateway-<version>.tar.gz` và file `.sha256`, gồm: `dist/server.js`, `node_modules` chỉ có production dependency (`npm ci --omit=dev`), `package.json`, `package-lock.json`, `docker-compose.yml`, `.env.template`, `openapi.yaml`, `run.sh`.
- Với `--with-image`, package có thêm `node-image.tar` (xuất bằng `docker save` cho `PLATFORM`, mặc định `linux/amd64`) và `node-image.txt` ghi image ID.
- Script đóng gói fail nếu `node_modules` chứa native addon (`*.node`, `binding.gyp`), vì file build trên macOS sẽ không chạy trên RedHat.
- Trên VM: giải nén, tạo `.env` từ `.env.template` (UAT và PROD dùng cùng tên file `.env`, chỉ khác giá trị) rồi chạy `./run.sh up`. `run.sh` tự `docker load` nếu image chưa có, hỗ trợ cả `docker compose` và `docker-compose` >= 1.27, không bao giờ pull image.
- Compose mount `dist/server.js` và `node_modules` ở chế độ chỉ đọc (kèm flag `z` cho SELinux).
- Container chạy user `node`, filesystem read-only, `cap_drop: ALL`, `no-new-privileges`, có giới hạn CPU/RAM, log rotation và healthcheck `/health`.
- Chỉ có **một** `docker-compose.yml` cho mọi môi trường. Khác biệt UAT/PROD nằm trong `.env` của từng máy: `BIND_ADDR` (mặc định `127.0.0.1`; PROD đặt reverse proxy TLS phía trước và `TRUST_PROXY=1`), `HOST_PORT`, `MEM_LIMIT`, `CPUS`, `CIC_BASE_URL`, credential.
- File `.env` thật bị git-ignore; chỉ commit `.env.template`. `run.sh` từ chối khởi động nếu `.env` còn giá trị `CHANGE_ME`. Thư mục `release/` cũng bị git-ignore.

## 15. OpenAPI

Implementation phải sinh `openapi.yaml` hoặc OpenAPI JSON cho các public endpoint:

- `GET /health`
- `POST /api/v1/cic/query`
- `POST /api/v1/cic/query-batch`
- `POST /api/v1/cic/download`

OpenAPI khai báo hai `apiKey` security scheme trong header và yêu cầu đồng thời cả `x-api-key` lẫn `x-api-secret` đối với các CIC endpoint. Swagger UI chỉ bật ngoài production hoặc phải được bảo vệ bằng cùng cơ chế xác thực.

## 16. Testing

### Authentication

- Chấp nhận đúng key và secret.
- Từ chối khi thiếu từng header.
- Từ chối key sai, secret sai, header rỗng hoặc header lặp.
- Xác nhận upstream không được gọi khi auth thất bại.
- Xác nhận credential không xuất hiện trong log/error.

### Query

- Validate 4 field `TenKH`, `CCCD_HoChieu`, `LoaiGT`, `MaSP`; thiếu hoặc sai kiểu trả `400`.
- Chỉ chấp nhận `S11T`/`R11T`.
- Reject unknown field (`TransID`, `MucDich`, `CheckInHouse`, ...).
- Payload CIC lấy đúng giá trị từ env cho các field còn lại và `TransID` được tự sinh, khác nhau giữa các request.
- Gắn đúng Bearer token.
- Giữ nguyên upstream JSON trong `data`.

### Batch query

- Mỗi chủ thể được tra cứu đủ các `productTypes`; thứ tự kết quả đúng như request.
- Tổng số lần gọi vượt `CIC_BATCH_MAX_REQUESTS` thì trả `400` và không gọi CIC.
- Số lần gọi đồng thời không vượt `CIC_BATCH_CONCURRENCY`, nhưng vẫn chạy song song.
- Một item lỗi không làm hỏng batch; chỉ một lần login cho nhiều lần gọi song song.
- Reject sản phẩm lạ hoặc trùng, chủ thể trùng, field thừa, danh sách rỗng.
- Dữ liệu khách hàng không xuất hiện trong log.

### Download

- Validate `YcIDs` (giới hạn số phần tử, độ dài, trùng lặp); reject unknown field (`KenhTraCuu`, `UserAction`, ...).
- Payload CIC lấy `KenhTraCuu`, `UserAction`, `API_SOURCEAPPID` từ env và `YcIDs` từ body.
- Trả đúng JSON response.
- Stream binary mà không buffer toàn bộ file.
- Không chuyển tiếp cookie hoặc header nội bộ.

### Token manager

- Login khi chưa có token.
- Dùng lại token còn hạn.
- Refresh token sắp hết hạn.
- Nhiều request đồng thời chỉ tạo một login call.
- Khi upstream trả `401`/`403`, refresh và replay đúng một lần.
- Không retry vô hạn khi login hoặc replay thất bại.
- Báo lỗi khi JSON path không tồn tại hoặc token rỗng.

### Resilience và error handling

- Timeout abort upstream và trả `504`.
- Network/TLS/upstream `5xx` trả đúng error contract.
- CIC `400`/`422` được sanitize trước khi trả client.
- Malformed upstream JSON trả `502`.
- Mọi response có cùng request ID ở header và body khi body là JSON.

Mọi test phải mock upstream, không được gọi CIC UAT thật trong unit/integration test.

## 17. Tiêu chí nghiệm thu

- [ ] Service chạy bằng Node.js 20 và Express.
- [ ] `npm ci`, `npm test` và `npm start` hoạt động theo tài liệu.
- [ ] Startup fail fast khi thiếu hoặc sai cấu hình bắt buộc.
- [ ] `/health` hoạt động không cần key pair và không gọi CIC.
- [ ] Hai CIC endpoint bắt buộc đúng `x-api-key` và `x-api-secret`.
- [ ] Login CIC được gọi nội bộ và token không xuất hiện trong public response/log.
- [ ] Token được cache, chống login đồng thời và refresh một lần khi CIC trả `401`/`403`.
- [ ] Client chỉ gửi `TenKH`, `CCCD_HoChieu`, `LoaiGT`, `MaSP` (query) và `YcIDs` (download); mọi thông tin còn lại lấy từ env.
- [ ] Query mapping đúng các field trong `Api_Spec.md`.
- [ ] `POST /api/v1/cic/query-batch` tra cứu mọi chủ thể cho mọi `productTypes` bằng `Promise.all`, giới hạn đồng thời, lỗi từng item không làm hỏng batch.
- [ ] Download hỗ trợ cả JSON và binary streaming.
- [ ] Validation lỗi không gọi upstream.
- [ ] Timeout, upstream error và validation error tuân theo error contract.
- [ ] Không hard-code credential hoặc tắt TLS verification.
- [ ] Test không phụ thuộc CIC UAT và bao phủ các luồng auth, token, query, download, timeout, error.
- [ ] Có `.env.template`, OpenAPI và hướng dẫn chạy local/Docker.

## 18. Ngoài phạm vi

- UI quản trị.
- Database hoặc lưu lịch sử tra cứu.
- Trả CIC Bearer token cho client.
- Generic proxy cho phép client truyền tùy ý upstream URL/path.
- Tự động retry request nghiệp vụ ngoài lần replay duy nhất sau lỗi token.
- Xác thực bằng OAuth2, mTLS hoặc chữ ký RSA/HMAC. Nếu “key pair” thực tế là public/private key, đặc tả authentication phải được thay đổi trước khi implementation.
