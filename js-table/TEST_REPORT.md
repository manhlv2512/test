# Báo cáo test – TableRenderer (`js-table/table.js`)

| Mục | Giá trị |
|---|---|
| Ngày test | 2026-12-26 |
| Trang test | http://localhost:8000/table_demo/ |
| Công cụ | MCP Playwright, Google Chrome 159.0.8154.113 |
| Mã nguồn | `js-table/table.js`, `js-table/table.css` (bản chưa minify, commit gốc `e010b96` + thay đổi chưa commit) |
| Cấu hình demo | `"loading": { "progressBar": true, "delay": 300 }`, `"exportTimeout": 60000` |
| Mock API | `BackendAPI.search` trễ 200ms. Độ trễ khác được giả lập bằng cách bọc `searchFunction` |

## Tổng kết

| Nhóm | Số case | Đạt | Không đạt |
|---|---|---|---|
| 1. Cấu hình `loading` | 10 | 10 | 0 |
| 2. Loading của table | 11 | 11 | 0 |
| 3. `showLoading` / `hideLoading` | 10 | 10 | 0 |
| 4. Export (`getAllData`) | 10 | 10 | 0 |
| 5. Select phụ thuộc (Process → Role) | 11 | 11 | 0 |
| **Tổng** | **52** | **52** | **0** |

Không có lỗi JS (`pageerror`) trong suốt quá trình test.

Có một hành vi cần lưu ý, xem mục [Vấn đề đã biết](#vấn-đề-đã-biết).

---

## 1. Cấu hình `loading`

Mỗi case tạo một `TableRenderer` mới với `loading` tương ứng, rồi kiểm tra `table.loadingConfig`.

| # | `loading` | Kỳ vọng | Kết quả | |
|---|---|---|---|---|
| C1 | không khai báo | `{ progressBar: true, delay: 0 }` | `{ progressBar: true, delay: 0 }` | ✅ |
| C2 | `{}` | `{ progressBar: true, delay: 0 }` | như kỳ vọng | ✅ |
| C3 | `{ delay: 300 }` | `delay: 300` | `delay: 300` | ✅ |
| C4 | `{ delay: "300" }` | `delay: 300` | `delay: 300` | ✅ |
| C5 | `{ delay: 0 }` | `delay: 0` | `delay: 0` | ✅ |
| C6 | `{ delay: null }` | `delay: 0` | `delay: 0` | ✅ |
| C7 | `{ progressBar: false }` | `progressBar: false` | `progressBar: false` | ✅ |
| C8 | `{ progressBar: true, delay: 500 }` | `delay: 500` | `delay: 500` | ✅ |
| C9 | `{ delay: -5 }` | thanh hiện ngay | có class `tr-busy` ngay | ✅ |
| C10 | `{ delay: "abc" }` | thanh hiện ngay | có class `tr-busy` ngay | ✅ |

Ghi chú: với C9 và C10, `loadingConfig.delay` giữ nguyên giá trị `-5` hoặc `NaN`, nhưng điều kiện `!(delay > 0)` trong `_showTableLoading()` coi các giá trị này như 0.

## 2. Loading của table (search, phân trang, sort, page size)

Theo dõi class của `.tr-table-wrap` và overlay `#tr-global-loading` theo từng frame. Thời gian tính từ lúc thao tác.

- `tr-busy`: thanh tiến trình đang hiện.
- `tr-is-loading`: bảng mờ và có spinner.

| # | Case | Kỳ vọng | Kết quả | |
|---|---|---|---|---|
| T1 | `delay 300`, API 100ms, bấm Next | Không hiện gì | Không hiện gì | ✅ |
| T2 | `delay 300`, API 1500ms | Thanh hiện sau 300ms, mờ sau thêm 800ms, tắt khi có dữ liệu | Thanh 328ms, mờ 1128ms, tắt 1530ms | ✅ |
| T3 | `delay 0`, API 100ms | Thanh hiện ngay, giữ tối thiểu 500ms | Thanh 29ms, tắt 529ms | ✅ |
| T4 | `progressBar: false`, API 1500ms | Không hiện gì | Không hiện gì | ✅ |
| T5a | Bấm nút "Tìm kiếm" (API 600ms) | Hiện thanh, gọi API 1 lần | 1 lần gọi, thanh 23ms đến 623ms | ✅ |
| T5b | Bấm sort cột | Hiện thanh | Thanh 21ms đến 622ms | ✅ |
| T5c | Đổi page size | Hiện thanh | Thanh 4ms đến 611ms | ✅ |
| T6 | Gọi trang 3 (API 1200ms), 50ms sau gọi trang 2 (API 150ms) | Giữ trang 2, bỏ response trang 3 về muộn | Cuối cùng vẫn trang 2, dòng đầu là "11", nút active là "2" | ✅ |
| T7 | Chiều cao bảng khi load | Không nhảy layout | Trước 505px, trong lúc load 505px (`min-height: 505px`), sau khi load `min-height` được xóa | ✅ |
| T8 | Hai lần load liên tiếp cách nhau 200ms | Thanh không tắt rồi bật lại | Thanh liên tục từ 7ms đến 607ms | ✅ |
| T9 | Overlay toàn trang trong T1 đến T8 | Không hiện | Không hiện lần nào | ✅ |

Ghi chú T5a: lần chạy đầu ghi nhận "không hiện gì" vì script tìm nút tên "Search", trong khi nút thật tên là "Tìm kiếm". Đây là lỗi của script test, không phải lỗi code. Chạy lại với đúng nút thì đạt.

## 3. `showLoading` / `hideLoading`

| # | Case | Kỳ vọng | Kết quả | |
|---|---|---|---|---|
| L0 | `hideLoading()` khi chưa từng show | Không lỗi | Không lỗi, overlay `none` | ✅ |
| L1 | `showLoading()` rồi `hideLoading()` | Hiện và tắt ngay | `flex`, rồi `none` | ✅ |
| L2 | `showLoading(300)`, hide lúc 100ms | Không hiện | `none` trong suốt quá trình | ✅ |
| L3 | `showLoading(300)`, chưa hide | Hiện sau 300ms, hide thì tắt ngay | 150ms `none`, 350ms `flex`, sau hide `none` | ✅ |
| L4 | `showLoading(300)` rồi `showLoading()` | Hiện ngay, timer chờ bị hủy | `flex` ngay, hide thì `none` | ✅ |
| L4b | `showLoading()` rồi `showLoading(300)` | Overlay vẫn hiện | `flex`, `flex`, rồi hide `none` | ✅ |
| L5 | `hideLoading()` gọi 2 lần | Không lỗi | `none` | ✅ |
| L6 | `Loading.show().hide()` (gọi nối) | Chạy được | `none` | ✅ |
| L7 | `showLoading()` từ ngoài, sau đó table load | Overlay vẫn giữ (table không đụng tới overlay) | `flex` | ✅ |
| L8 | Demo "View detail" (`showLoading(300)`, API 400ms) | Hiện sau 300ms, tắt khi mở popup | Overlay 324ms, tắt 430ms, popup mở | ✅ |

Ghi chú L8: overlay chỉ hiện khoảng 100ms. Nguyên nhân là API trả về ngay sau ngưỡng delay. Code không có thời gian hiện tối thiểu vì `hideLoading()` được yêu cầu tắt ngay.

## 4. Export (`getAllData`)

| # | Case | Kỳ vọng | Kết quả | |
|---|---|---|---|---|
| E1 | Bình thường | Đủ dữ liệu, overlay còn trong lúc callback chạy, tắt sau đó | 1543 dòng, overlay `flex` lúc callback, sau đó `none` | ✅ |
| E2 | API gọi `cb(null, err)` | Callback nhận error, overlay tắt | `data = []`, `err = "500"`, overlay tắt | ✅ |
| E3 | API gọi `cb({ error })` | Như E2 | `err = "Forbidden"`, overlay tắt | ✅ |
| E4 | `searchFunction` ném exception | Như E2 | `err = "boom"`, overlay tắt | ✅ |
| E5 | `exportTimeout` 300ms, API trả về lúc 700ms | Callback nhận lỗi timeout, response về muộn bị bỏ qua | Callback chạy 1 lần với lỗi timeout, overlay tắt | ✅ |
| E6 | Callback trả về Promise (resolve sau 400ms) | Overlay chờ Promise xong mới tắt | Trong lúc chạy `flex`, sau khi resolve `none` | ✅ |
| E6b | Callback trả về Promise bị reject | Overlay vẫn tắt | `none` | ✅ |
| E7 | Callback ném lỗi | Overlay vẫn tắt, lỗi được ném ra ngoài | `none`, bắt được "Uncaught Error: cb loi" | ✅ |
| E8 | Filter trong request | Dùng filter đã search (không lấy giá trị đang nhập trên form), `pageSize` bằng `total` | Trước search: `filters: {}`, `pageSize: 1543`. Sau search OPEN: `filters: {status: "OPEN"}`, `pageSize: 514` | ✅ |
| E9 | Nút Export trên giao diện demo | Disable khi đang chờ, bật lại sau, có toast | Disable từ 53ms, bật lại lúc 253ms, toast "Export successful 1543 rows…" | ✅ |

## 5. Select phụ thuộc (Process → Role)

Cấu hình demo: `role` có `dependsOn: "process"`. Provider giả lập API trễ 300ms (process) và 400ms (role).

| # | Case | Kỳ vọng | Kết quả | |
|---|---|---|---|---|
| D1 | Trạng thái ban đầu | Role bị disable, danh sách rỗng. Process có options | Role disable. Process có LEAVE, PURCHASE, CONTRACT | ✅ |
| D2a | Chọn Process = PURCHASE, đang nạp | Role chưa có options | Role chưa có options | ✅ |
| D2b | Nạp xong | Role có options của PURCHASE, enable | Requester, Manager, Finance, Director | ✅ |
| D3a | Đang chọn Finance, đổi Process sang LEAVE | Xóa giá trị Role, không disable (không nháy) | enable, rỗng, `val = ""` | ✅ |
| D3b | Nạp xong | Role có options của LEAVE | Employee, Manager, HR | ✅ |
| D4 | Đổi CONTRACT, rồi PURCHASE sau 100ms | Role theo lựa chọn cuối (PURCHASE) | Requester, Manager, Finance, Director | ✅ |
| D5 | Xóa Process | Role disable lại, rỗng | disable, rỗng | ✅ |
| D6 | `setSearchModel({ process: "CONTRACT", role: "Legal" })` | Nạp options và chọn lại Legal | Legal, Finance, Director; `val = Legal` | ✅ |
| D7 | `resetFilter()` | Role disable lại | disable, rỗng | ✅ |
| D8 | Filter gửi lên API khi search | Có cả process và role | `{"process":"LEAVE","role":"HR"}` | ✅ |
| D9 | Provider ném lỗi, hoặc trả về Promise bị reject | Role rỗng, không crash, ghi lỗi vào console | Rỗng, `console.error` được gọi 1 lần, không có lỗi JS | ✅ |

---

## Vấn đề đã biết

### X1. Export tắt luôn overlay do code ngoài tự bật

- **Cách tái hiện:** gọi `showLoading()`, sau đó gọi `table.getAllData(...)`.
- **Kết quả:** khi export xong, overlay tắt, kể cả phần do `showLoading()` bật.
- **Nguyên nhân:** cả hai dùng chung một overlay (`#tr-global-loading`), và `getAllData()` gọi `Loading.hide()` khi xong.
- **Ảnh hưởng:** hiện chưa có. Demo không có luồng nào bật `showLoading()` rồi mới export.
- **Hướng xử lý (nếu cần):** dùng bộ đếm số lần show/hide cho overlay, hoặc để `getAllData()` không tắt overlay nếu nó không phải bên bật.

## Ngoài phạm vi test

- Bản minify `dist/table.min.js` và `dist/table.min.css` chưa được build lại, nên chưa được test.
- Chưa test với API thật. Mọi độ trễ đều là giả lập.
- Chưa test trên trình duyệt khác Chrome, chưa test giao diện mobile.
- Chưa kiểm tra bằng mắt (ảnh chụp) cho từng case. Kết quả dựa trên trạng thái DOM theo từng frame.
- Field cha loại text hoặc date của select phụ thuộc chưa được test (demo chỉ có field cha là select).
- Hiển thị dropdown Role khi người dùng mở ra trong lúc đang nạp (danh sách trống) chưa được kiểm tra.
