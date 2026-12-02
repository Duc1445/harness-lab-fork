# Quy tắc nghiệp vụ M5 (bản nháp chờ review)

R1–R10 nằm trong `docs/spec.md`. R11–R16 (voucher) nằm trong `tests/cham/m3.test.ts`. M5 đánh số từ R17.
Đề nói "checkout": repo không có endpoint đó, `lostTicket` đặt trên `POST /parking/fee`.
Mục đánh dấu **(chọn)** là quyết định đã chốt khi brainstorming. Mục **(giả định)** là người viết tự chọn, cần xác nhận.

## Vé tháng — `POST /parking/passes`

**R17. Đăng ký vé tháng.** Request `{ plate, vehicle, month: "YYYY-MM" }` → `201 { plate, vehicle, month, price }`.
- Giá: `motorbike` 120.000đ, `car` 1.500.000đ.
- Thứ tự kiểm lỗi, đều `400`: `INVALID_VEHICLE` → `INVALID_PLATE` (không phải chuỗi hoặc rỗng sau `trim`) → `INVALID_MONTH` (không đúng `YYYY-MM`, tháng 01–12) → `PASS_EXISTS` (đã có vé cùng biển số + loại xe + tháng).
- Biển số được `trim` và viết hoa trước khi lưu và so khớp. **(giả định)**
- Cùng biển số, khác tháng hoặc khác loại xe → đăng ký được. **(giả định)**
- Cho phép đăng ký tháng đã qua. Không có thanh toán, không có endpoint xem/hủy vé. **(giả định)**
- Tháng = từ 00:00 ngày 1 đến trước 00:00 ngày 1 tháng sau, giờ Việt Nam (R5).

**R18. Vé tháng khi tính phí.** `POST /parking/fee` có thêm trường tùy chọn `plate`. **(chọn)**
- Có vé khi `plate` (sau `trim` + viết hoa) và `vehicle` trùng với một vé đã đăng ký.
- Không gửi `plate`, hoặc không có vé khớp → tính R1–R5 như cũ.
- `plate` có nhưng không phải chuỗi hoặc rỗng → `400 INVALID_PLATE`.
- Phần thời gian nằm trong tháng có vé: 0đ. Nhiều tháng liền nhau đều có vé thì các tháng đó đều 0đ.
- Phần nằm ngoài các tháng có vé: tách thành từng đoạn, mỗi đoạn tính R1–R5 **độc lập**. **(chọn)**
  - R1 xét thời gian của từng đoạn. R4 chia khối 24 giờ từ đầu từng đoạn. R2 đếm mốc 00:00 trong `(đầu đoạn, cuối đoạn]`.
  - Hệ quả: lượt gửi cắt tháng ở cả hai đầu có thể bị tính hai lần phí lượt xe máy (xem ví dụ V9).
- `originalFee` là phí sau khi trừ phần vé tháng. Voucher (R12–R16) tính trên số này.

## Mất vé — `lostTicket` trên `POST /parking/fee`

**R19. Phạt mất vé.**
- `lostTicket: true` → `originalFee` = phí gửi (sau R1–R5 và R18) + 200.000đ. **(chọn: gộp vào originalFee)**
- Voucher tính trên **phí gửi**, không tính trên tiền phạt. `discount` không vượt phí gửi.
- `fee = originalFee − discount`.
- Phạt vẫn cộng khi phí gửi bằng 0 (R1 hoặc vé tháng). **(chọn)**
- `lostTicket` không phải boolean → `400 INVALID_LOST_TICKET`. Thiếu hoặc `false` → không phạt.
- Thứ tự kiểm lỗi trên `/parking/fee`: `INVALID_VEHICLE` → `INVALID_PLATE` → `INVALID_TIME` → `INVALID_LOST_TICKET` → lỗi voucher. **(giả định)**
- Voucher sai vẫn báo lỗi dù phí gửi bằng 0.

## Báo cáo doanh thu — `GET /parking/reports/daily?date=YYYY-MM-DD`

**R20. Doanh thu theo ngày.** `200 { date, total, count }`. **(giả định: hình dạng response)**
- `total` = tổng `amount` các webhook `status = SUCCESS` có `paid_at` trong `[00:00, 24:00)` ngày `date` giờ Việt Nam (R5).
- `count` = số bản ghi được cộng. `FAILED` không cộng.
- Bản ghi trùng `payment_id` không cộng lần hai (R9). Kho giữ bản đầu tiên: nếu `payment_id` đã vào kho với `FAILED`, gửi lại với `SUCCESS` vẫn bị bỏ.
- Ngày không có giao dịch → `total: 0, count: 0`.

**R21. Kiểm `date`.** Thiếu, không đúng `YYYY-MM-DD`, hoặc không là ngày lịch có thật (vd `2026-02-30`) → `400 INVALID_DATE`.

## Bảng ví dụ nghiệm thu

Mọi giờ là giờ Việt Nam trừ khi ghi `Z`. Vé = vé tháng 12/2026 của đúng biển số và loại xe, trừ khi ghi khác.

### Đăng ký vé (R17)

| # | Request | Kết quả |
|---|---------|---------|
| P1 | car, `51A-12345`, `2026-12` | 201, price 1.500.000 |
| P2 | motorbike, ` 59x1-99999 `, `2026-12` | 201, plate `59X1-99999`, price 120.000 |
| P3 | đăng ký lại đúng P1 | 400 `PASS_EXISTS` |
| P4 | P1 nhưng month `2027-01` | 201 |
| P5 | P1 nhưng vehicle `motorbike` | 201, price 120.000 |
| P6 | vehicle `bus` | 400 `INVALID_VEHICLE` |
| P7 | plate `"  "` | 400 `INVALID_PLATE` |
| P8 | month `2026-13` hoặc `2026-1` | 400 `INVALID_MONTH` |
| P9 | vehicle `x` và month `x` | 400 `INVALID_VEHICLE` (vehicle kiểm trước) |

### Phí có vé tháng (R18)

| # | Xe | Vé | checkIn → checkOut | originalFee | Giải thích |
|---|----|----|--------------------|-------------|-----------|
| V1 | car | T12 | 12-05 08:00 → 12-06 20:00 | 0 | nằm trong tháng |
| V2 | motorbike | T12 | 12-31 20:00 → 01-01 08:00 | 5.000 | đoạn ngoài 01-01 00:00→08:00, mốc 00:00 là đầu đoạn nên không tính đêm |
| V3 | car | T12 | 11-30 22:00 → 12-01 03:00 | 25.000 | đoạn ngoài 2 giờ |
| V4 | car | T12 | 11-30 23:50 → 12-01 03:00 | 0 | đoạn ngoài 10 phút ≤ 15 phút (R1) |
| V5 | car | T12 | 11-30 23:45 → 12-01 03:00 | 0 | đoạn ngoài đúng 15 phút (R1) |
| V6 | car | T12 | 11-30 23:30 → 12-01 03:00 | 25.000 | đoạn ngoài 30 phút > 15 phút |
| V7 | motorbike | T12 | 12-31 23:30 → 01-01 00:20 | 5.000 | đoạn ngoài 20 phút |
| V8 | car | T11 + T12 | 11-30 12:00 → 12-01 12:00 | 0 | hai tháng liền nhau |
| V9 | motorbike | T12 | 11-30 10:00 → 01-01 10:00 | 20.000 | đoạn 1: 14 giờ, ra đúng 00:00 nên có 1 mốc → 15.000. Đoạn 2: 5.000 |
| V10 | car | T12 | 11-30T17:00Z → 11-30T20:00Z | 0 | 17:00Z = 12-01 00:00 giờ VN, nằm trong tháng |
| V11 | car | không gửi `plate` | 12-05 08:00 → 12-05 10:00 | 25.000 | không có `plate` → tính thường |
| V12 | car | vé của biển số khác | 12-05 08:00 → 12-05 10:00 | 25.000 | |
| V13 | car | vé của `motorbike` cùng biển số | 12-05 08:00 → 12-05 10:00 | 25.000 | khác loại xe |
| V14 | car | `plate: ""` | bất kỳ hợp lệ | 400 `INVALID_PLATE` | |

### Mất vé (R19)

| # | Xe | Tình huống | voucher | lostTicket | originalFee | discount | fee |
|---|----|-----------|---------|------------|-------------|----------|-----|
| L1 | car | 08:00 → 13:30 (phí gửi 65.000) | — | true | 265.000 | 0 | 265.000 |
| L2 | car | như L1 | GIAM15 | true | 265.000 | 9.000 | 256.000 |
| L3 | car | như L1 | OTO25K | true | 265.000 | 25.000 | 240.000 |
| L4 | motorbike | 10 phút (phí gửi 0) | — | true | 200.000 | 0 | 200.000 |
| L5 | car | 10 phút | OTO25K | true | 200.000 | 0 | 200.000 |
| L6 | car | có vé, 12-05 08:00 → 12-06 08:00 | — | true | 200.000 | 0 | 200.000 |
| L7 | car | như L1 | — | false | 65.000 | 0 | 65.000 |
| L8 | car | như L1 | — | `"true"` (chuỗi) | 400 `INVALID_LOST_TICKET` | | |
| L9 | motorbike | như L1 | OTO25K | true | 400 `VOUCHER_NOT_APPLICABLE` | | |

(Phí gửi 65.000 của L1: ô tô 5 giờ 30 phút, R3.)

### Báo cáo ngày (R20, R21), hỏi `date = 2026-12-02`

| # | paid_at | status | Kết quả |
|---|---------|--------|---------|
| D1 | `2026-12-01T17:00:00Z` (= 12-02 00:00) | SUCCESS | tính |
| D2 | `2026-12-02T16:59:59Z` (= 12-02 23:59:59) | SUCCESS | tính |
| D3 | `2026-12-02T17:00:00Z` (= 12-03 00:00) | SUCCESS | không tính |
| D4 | `2026-12-01T16:59:59Z` (= 12-01 23:59:59) | SUCCESS | không tính |
| D5 | `2026-12-02T09:00:00+07:00` | SUCCESS | tính |
| D6 | trong ngày | FAILED | không tính |
| D7 | gửi 2 lần cùng `payment_id`, trong ngày | SUCCESS | tính 1 lần |
| D8 | `payment_id` trùng: lần 1 FAILED, lần 2 SUCCESS | | không tính (kho giữ bản đầu) |
| D9 | không có giao dịch nào | | 200 `total 0, count 0` |
| D10 | 2 giao dịch 10.000 và 5.000 trong ngày | SUCCESS | `total 15.000, count 2` |
| D11 | `date` thiếu / `02-12-2026` / `2026-02-30` | | 400 `INVALID_DATE` |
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
