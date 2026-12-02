# Quy tắc nghiệp vụ M5

R1–R10 nằm trong `docs/spec.md`; R11–R16 (voucher) nằm trong `tests/cham/m3.test.ts`. M5 đánh số tiếp từ R17.
Các điểm đánh dấu (*) là giả định do người viết chọn khi đề chưa nói rõ. Cần xác nhận lại.

## Vé tháng — `POST /parking/passes`

Request `{ "plate", "vehicle", "month": "YYYY-MM" }` → `201 { plate, vehicle, month, price }`.

**R17. Đăng ký vé tháng.**
- Giá: `motorbike` 120.000đ, `car` 1.500.000đ.
- Kiểm theo thứ tự: `INVALID_VEHICLE` → `INVALID_PLATE` (rỗng/không phải chuỗi) → `INVALID_MONTH` (không đúng `YYYY-MM`, tháng 01–12) → `PASS_EXISTS` (cùng biển số + loại xe + tháng, đã đăng ký). Tất cả `400`.
- (*) Biển số được `trim` và viết hoa trước khi lưu/so khớp.
- Tháng = từ 00:00 ngày 1 đến trước 00:00 ngày 1 tháng sau, giờ Việt Nam (R5).

**R18. Vé tháng trên `POST /parking/fee`.**
- (*) Request fee có thêm `plate` (tùy chọn). Có `plate` trùng vé (cùng loại xe) thì phần thời gian nằm trong tháng của vé là 0đ.
- Phần nằm ngoài tháng tính theo R1–R5 trên **từng đoạn ngoài tháng** (R1, R4 tính riêng mỗi đoạn; (*) không gộp).
- `plate` có nhưng rỗng/không phải chuỗi → `400 INVALID_PLATE`.

| # | Vé | Xe | checkIn → checkOut (giờ VN) | originalFee |
|---|----|----|-----------------------------|-------------|
| 1 | T12/2026 | car | 12-05 08:00 → 12-06 20:00 | 0 |
| 2 | T12/2026 | motorbike | 12-31 20:00 → 01-01 08:00 | 5.000 (đoạn 01-01 00:00→08:00 không qua đêm, 8h > 15') |
| 3 | T12/2026 | car | 11-30 22:00 → 12-01 03:00 | 25.000 (đoạn 22:00→00:00 = 2h) |
| 4 | T12/2026 | car | 11-30 23:50 → 12-01 03:00 | 0 (đoạn ngoài 10 phút ≤ 15', R1) |
| 5 | T12/2026 | motorbike | 12-31 23:30 → 01-01 00:20 | 5.000 (đoạn ngoài 20' > 15'; mốc 00:00 là đầu đoạn nên không tính đêm) |
| 6 | T11 + T12 | car | 11-30 12:00 → 12-01 12:00 | 0 |
| 7 | không vé / vé xe khác / vé biển khác | car | bất kỳ | tính R1–R5 như cũ |

## Mất vé — cờ `lostTicket` trên `POST /parking/fee`

**R19. Phạt mất vé.**
- `lostTicket: true` → `originalFee` = phí gốc (sau R1–R5, R18) + **200.000đ**.
- Voucher (R12–R16) tính trên phí gốc, **không** trên tiền phạt; `discount` không vượt phí gốc.
- `fee = originalFee − discount`.
- (*) Phạt cộng cả khi phí gốc = 0 (R1 hoặc vé tháng).
- `lostTicket` không phải boolean → `400 INVALID_LOST_TICKET`. `false`/thiếu → không phạt.

| # | Xe | Thời gian | voucher | originalFee | discount | fee |
|---|----|-----------|---------|-------------|----------|-----|
| 1 | car | 5h30 | — | 265.000 | 0 | 265.000 |
| 2 | car | 5h30 | GIAM15 | 265.000 | 9.000 | 256.000 |
| 3 | car | 5h30 | OTO25K | 265.000 | 25.000 | 240.000 |
| 4 | motorbike | 10 phút | — | 200.000 | 0 | 200.000 |
| 5 | car | 5h30 | `lostTicket:false` | 65.000 | 0 | 65.000 |

## Báo cáo doanh thu — `GET /parking/reports/daily?date=YYYY-MM-DD`

**R20. Doanh thu theo ngày.**
- `200 { date, total, count }`: `total` = tổng `amount` các webhook `status = SUCCESS` có `paid_at` trong `[00:00, 24:00)` ngày đó giờ Việt Nam (R5); `count` = số bản ghi.
- `FAILED` không tính. Bản ghi trùng `payment_id` không tính lần hai (R9, kho đã chặn).
- Ngày không có giao dịch → `total: 0, count: 0`.

**R21. Kiểm `date`.** Thiếu, sai định dạng `YYYY-MM-DD`, hoặc không là ngày lịch có thật (vd `2026-02-30`) → `400 INVALID_DATE`.

| # | paid_at | status | Ngày hỏi | Kết quả |
|---|---------|--------|----------|---------|
| 1 | 2026-12-01T17:00:00Z (= 12-02 00:00 VN) | SUCCESS | 12-02 | tính |
| 2 | 2026-12-02T16:59:59Z (= 12-02 23:59:59 VN) | SUCCESS | 12-02 | tính |
| 3 | 2026-12-02T17:00:00Z (= 12-03 00:00 VN) | SUCCESS | 12-02 | không tính |
| 4 | 2026-12-01T16:59:59Z (= 12-01 23:59:59 VN) | SUCCESS | 12-02 | không tính |
| 5 | trong ngày | FAILED | 12-02 | không tính |
| 6 | gửi 2 lần cùng `payment_id` | SUCCESS | 12-02 | tính 1 lần |
| 7 | `2026-12-02T09:00:00+07:00` | SUCCESS | 12-02 | tính |
