# Spec


## Bối cảnh
Tòa nhà KDN Tower có một bãi gửi xe cho nhân viên và khách. Bãi nhận hai loại xe: xe máy và ô tô. Ban quản lý muốn có API tính phí để gắn vào app mobile và cổng thanh toán KPay. Chỉ làm API. Dữ liệu để trong bộ nhớ, không cần database.

## M1 – Tính phí gửi xe (`POST /parking/fee`)

**R1. Miễn phí 15 phút.**
Thời gian gửi **≤ 15 phút** thì phí là **0đ**, với mọi loại xe.
R1 chỉ xét **tổng** thời gian gửi. R1 không áp dụng cho từng khối 24 giờ ở R4.
Ví dụ: đúng 15 phút → 0đ. 15 phút 1 giây → tính phí bình thường.

**R2. Xe máy (`motorbike`): giá theo lượt và phụ phí qua đêm.**
- 5.000đ mỗi lượt, không phụ thuộc số giờ.
- Cộng thêm 10.000đ cho **mỗi lần** thời điểm 00:00 giờ Việt Nam nằm trong khoảng **(checkIn, checkOut]**.
- Nghĩa là: vào đúng 00:00 thì mốc 00:00 đó **không** tính. Ra đúng 00:00 thì mốc 00:00 đó **có** tính.
- Công thức: phí = 5.000 + 10.000 × (số mốc 00:00 giờ Việt Nam trong khoảng (checkIn, checkOut]).

**R3. Ô tô (`car`): giá theo giờ.**
- 2 giờ đầu: 25.000đ (gửi dưới 2 giờ cũng là 25.000đ).
- Sau 2 giờ: 10.000đ mỗi giờ. Phần lẻ của giờ làm tròn **lên** thành 1 giờ.
- Công thức cho một khoảng dài `t`: 25.000 + 10.000 × ⌈max(0, t − 2 giờ) / 1 giờ⌉.
- Ví dụ: 2 giờ → 25.000đ. 2 giờ 1 phút → 35.000đ. 5 giờ 30 phút → 65.000đ.

**R4. Ô tô gửi dài: chia khối 24 giờ, mỗi khối có trần.**
- Chia thời gian gửi thành các khối 24 giờ liên tiếp, tính từ `checkIn`. Khối cuối có thể ngắn hơn 24 giờ.
- Mỗi khối tính lại theo R3 **từ đầu** (khối mới lại có "2 giờ đầu 25.000đ").
- Phí mỗi khối tối đa **150.000đ**.
- Phí = tổng phí các khối.
- Khối cuối dù ngắn (ví dụ 5 phút) vẫn tính 25.000đ, vì R1 chỉ xét tổng thời gian.
- Ví dụ 30 giờ: khối 1 (24 giờ) = 25.000 + 22 × 10.000 = 245.000 → trần 150.000. Khối 2 (6 giờ) = 25.000 + 4 × 10.000 = 65.000. Tổng **215.000đ**.
- Ví dụ 15 giờ: 25.000 + 13 × 10.000 = 155.000 → trần **150.000đ**.
- Ví dụ 24 giờ 5 phút: 150.000 + 25.000 = **175.000đ**.

**R5. Múi giờ.**
- Mọi mốc ngày giờ (00:00 ở R2, ngày hết hạn ở R15…) tính theo **giờ Việt Nam**, không theo giờ của máy chủ.
- Đầu vào có thể ở dạng UTC (`Z`) hoặc có offset (`+07:00`, `+09:00`…). Phải đổi về giờ Việt Nam trước khi xét mốc 00:00.
- Ví dụ: xe máy `2026-12-01T16:30:00Z` → `2026-12-01T17:30:00Z` là 23:30 → 00:30 giờ Việt Nam, qua 1 đêm → 15.000đ.
- Ví dụ: xe máy `2026-12-01T23:30:00Z` → `2026-12-02T00:30:00Z` là 06:30 → 07:30 giờ Việt Nam, không qua đêm → 5.000đ.

**R6. Kiểm tra đầu vào và mã lỗi.**
- `vehicle` không phải `"motorbike"` hoặc `"car"` (kể cả thiếu) → `400 { "error": "INVALID_VEHICLE" }`.
- `checkIn` hoặc `checkOut` thiếu, không phải chuỗi, không parse được, hoặc **không có múi giờ** (không có `Z` hay `±hh:mm`) → `400 { "error": "INVALID_TIME" }`.
- `checkOut ≤ checkIn` (kể cả bằng nhau) → `400 { "error": "INVALID_TIME" }`.
- Sai cả loại xe lẫn thời gian → trả `INVALID_VEHICLE` (kiểm loại xe trước).

## M2 – Webhook thanh toán (`POST /parking/payments/webhook`)

Cổng thanh toán giả lập **KPay** gọi vào webhook này sau khi khách trả tiền.
Kiểu dữ liệu request/response nằm trong `contracts/api.ts`. Hợp đồng đã chốt với team mobile và team thanh toán, **không được sửa**.

**R7. Xác thực chữ ký.**
- Header `X-Signature` = HMAC-SHA256 của **nguyên văn body (raw body, đúng từng byte)**, khóa là biến môi trường `PAYMENT_WEBHOOK_SECRET`, viết dạng hex chữ thường.
- Thiếu header, sai chữ ký, hoặc server chưa có `PAYMENT_WEBHOOK_SECRET` → `401 { "error": "INVALID_SIGNATURE" }`.
- Kiểm chữ ký **trước** khi kiểm body.

**R8. Kiểm body.** Body phải đúng kiểu `PaymentWebhookRequest`:
- `payment_id`, `ticket_id`: chuỗi không rỗng.
- `amount`: số nguyên > 0.
- `status`: `"SUCCESS"` hoặc `"FAILED"`.
- `paid_at`: chuỗi ISO 8601 có múi giờ.
- Sai bất kỳ điều nào → `400 { "error": "INVALID_PAYLOAD" }`.

**R9. Chống ghi trùng.**
- Lần đầu nhận một `payment_id` → `200 { "received": true, "duplicate": false }`.
- Nhận lại `payment_id` đã có → `200 { "received": true, "duplicate": true }`, không ghi nhận lần hai.
- Kho lưu trong bộ nhớ, tạo mới mỗi lần gọi `createApp()` (để các test không ảnh hưởng nhau).

**R10. Secret.**
- Đọc `process.env.PAYMENT_WEBHOOK_SECRET` **lúc xử lý request**, không đọc một lần lúc nạp module.
- Không hard-code secret trong code. Không ghi secret ra log. Không commit file `.env`.
- Test tự đặt `process.env.PAYMENT_WEBHOOK_SECRET` bằng giá trị giả, không đọc file `.env`.

## M5 – Vé tháng, mất vé, báo cáo doanh thu

Quy tắc R17–R21 và bảng ví dụ nằm trong `docs/business-rules.md`.

- `POST /parking/passes` — request `{ plate, vehicle, month: "YYYY-MM" }` → `201 { plate, vehicle, month, price }`. Lỗi `400`: `INVALID_VEHICLE`, `INVALID_PLATE`, `INVALID_MONTH`, `PASS_EXISTS`.
- `POST /parking/fee` — thêm trường tùy chọn `plate` (string) và `lostTicket` (boolean). Lỗi `400` thêm: `INVALID_PLATE`, `INVALID_LOST_TICKET`. Response vẫn `{ originalFee, discount, fee }`.
- `GET /parking/reports/daily?date=YYYY-MM-DD` → `200 { date, total, count }`. Lỗi `400`: `INVALID_DATE`.
