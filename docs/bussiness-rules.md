# Quy tắc nghiệp vụ gốc – Phí gửi xe (bãi xe KDN Tower)

Đây là bản quy tắc gốc. Nhóm dùng file này để viết `docs/business-rules.md` ở Bước 2.
Quy tắc đánh số R1, R2… Các mốc sau dùng lại quy tắc của mốc trước.

## Quy ước chung

- Tiền tính bằng đồng (VND), luôn là số nguyên.
- "Thời gian gửi" = `checkOut − checkIn`, tính đúng như đầu vào, không làm tròn (kể cả phần lẻ của giây).
- Body không phải JSON hợp lệ: không chấm, để Express xử lý mặc định.
- "Giờ Việt Nam" = múi giờ `Asia/Ho_Chi_Minh` (UTC+7, không có giờ mùa hè).
