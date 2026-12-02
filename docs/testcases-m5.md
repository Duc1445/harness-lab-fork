# Bảng test case M5

Mỗi dòng = 1 test, tên test bắt đầu bằng `R<số>: <mã dòng>`. Giờ là giờ Việt Nam trừ khi ghi `Z`.
Quy tắc đầy đủ: `docs/business-rules.md`. Kết quả hiện tại: `npm run verify` xanh, 139 test.

## Vé tháng: `tests/parking-pass.test.ts`

### R17 đăng ký vé `POST /parking/passes`

| ID | Input | Kỳ vọng |
|----|-------|---------|
| P1 | car, `51A-12345`, `2026-12` | 201, price 1.500.000 |
| P2 | motorbike, ` 59x1-99999 `, `2026-12` | 201, plate `59X1-99999`, price 120.000 |
| P3 | đăng ký lại đúng P1 | 400 `PASS_EXISTS` |
| P4 | P1, month `2027-01` | 201 |
| P5 | P1, vehicle `motorbike` | 201, price 120.000 |
| P6 | vehicle `bus` | 400 `INVALID_VEHICLE` |
| P7 | plate `"  "` | 400 `INVALID_PLATE` |
| P8 | month `2026-13` và `2026-1` (2 test) | 400 `INVALID_MONTH` |
| P9 | vehicle `x`, month `x` | 400 `INVALID_VEHICLE` |
| — | `createApp()` mới, đăng ký lại P1 | 201 (kho vé mới) |

### R18 phí có vé `POST /parking/fee` (vé T12/2026 của đúng biển số + loại xe)

| ID | Xe | checkIn → checkOut | originalFee |
|----|----|--------------------|-------------|
| V1 | car | 12-05 08:00 → 12-06 20:00 | 0 |
| V2 | motorbike | 12-31 20:00 → 01-01 08:00 | 5.000 |
| V3 | car | 11-30 22:00 → 12-01 03:00 | 25.000 |
| V4 | car | 11-30 23:50 → 12-01 03:00 | 0 (đoạn ngoài 10') |
| V5 | car | 11-30 23:45 → 12-01 03:00 | 0 (đoạn ngoài đúng 15') |
| V6 | car | 11-30 23:30 → 12-01 03:00 | 25.000 (đoạn ngoài 30') |
| V7 | motorbike | 12-31 23:30 → 01-01 00:20 | 5.000 |
| V8 | car, vé T11 + T12 | 11-30 12:00 → 12-01 12:00 | 0 |
| V9 | motorbike | 11-30 10:00 → 01-01 10:00 | 20.000 (15.000 + 5.000) |
| V10 | car | `11-30T17:00Z` → `11-30T20:00Z` | 0 |
| V11 | car, không gửi `plate` | 12-05 08:00 → 10:00 | 25.000 |
| V12 | car, vé của biển số khác | 12-05 08:00 → 10:00 | 25.000 |
| V13 | car, vé của motorbike cùng biển | 12-05 08:00 → 10:00 | 25.000 |
| V14 | `plate: ""` | hợp lệ | 400 `INVALID_PLATE` |
| — | `plate: " 51a-12345 "`, vé `51A-12345` | 12-05 08:00 → 12-06 08:00 | 0 (chuẩn hóa) |

## Mất vé: `tests/lost-ticket.test.ts` (R19)

Phí gửi 65.000 = ô tô 08:00 → 13:30. `—` = không gửi voucher.

| ID | Tình huống | voucher | lostTicket | originalFee | discount | fee |
|----|-----------|---------|------------|-------------|----------|-----|
| L1 | ô tô 5h30 | — | true | 265.000 | 0 | 265.000 |
| L2 | ô tô 5h30 | GIAM15 | true | 265.000 | 9.000 | 256.000 |
| L3 | ô tô 5h30 | OTO25K | true | 265.000 | 25.000 | 240.000 |
| L4 | xe máy 10 phút | — | true | 200.000 | 0 | 200.000 |
| L5 | ô tô 10 phút | OTO25K | true | 200.000 | 0 | 200.000 |
| L6 | ô tô có vé, 12-05 08:00 → 12-06 08:00 | — | true | 200.000 | 0 | 200.000 |
| L7 | ô tô 5h30 | — | false | 65.000 | 0 | 65.000 |
| L8 | ô tô 5h30 | — | `"true"` | 400 `INVALID_LOST_TICKET` | | |
| L9 | xe máy 5h30 | OTO25K | true | 400 `VOUCHER_NOT_APPLICABLE` | | |
| — | ô tô 10 phút | `XXX` | true | 400 `INVALID_VOUCHER` | | |
| — | `checkOut: "x"`, `lostTicket: 1` | — | | 400 `INVALID_TIME` (trước `INVALID_LOST_TICKET`) | | |

## Báo cáo ngày: `tests/daily-report.test.ts` (R20, R21), hỏi `date=2026-12-02`

| ID | paid_at | status | Kỳ vọng |
|----|---------|--------|---------|
| D1 | `2026-12-01T17:00:00Z` | SUCCESS | total 10.000, count 1 |
| D2 | `2026-12-02T16:59:59Z` | SUCCESS | total 10.000, count 1 |
| D3 | `2026-12-02T17:00:00Z` | SUCCESS | total 0, count 0 |
| D4 | `2026-12-01T16:59:59Z` | SUCCESS | total 0, count 0 |
| D5 | `2026-12-02T09:00:00+07:00` | SUCCESS | total 10.000, count 1 |
| D6 | `2026-12-02T03:00:00Z` | FAILED | total 0, count 0 |
| D7 | gửi 2 lần cùng `payment_id` | SUCCESS | total 10.000, count 1 |
| D8 | cùng `payment_id`: FAILED rồi SUCCESS | | total 0, count 0 |
| D9 | không có giao dịch | | total 0, count 0 |
| D10 | 2 giao dịch 10.000 và 5.000 | SUCCESS | total 15.000, count 2 |
| D11 | `date` thiếu / `02-12-2026` / `2026-02-30` (3 test) | | 400 `INVALID_DATE` |
