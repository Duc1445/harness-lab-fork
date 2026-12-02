# harness-lab

Repo gốc cho Buổi 3 khoá **Everything Claude Code** (bộ phận KDN, Kaopiz). Đây là khung API Node.js + TypeScript + Express tối thiểu. Mỗi nhóm fork repo này về và phát triển theo đề bài của nhóm.

> Mọi dữ liệu và secret dùng trong khoá học đều là **giả**. Không đưa code hay dữ liệu dự án thật vào repo này.

## Cài đặt

Yêu cầu Node.js 20 trở lên.

```bash
npm ci
npm test
```

## Lệnh

| Lệnh | Tác dụng |
|---|---|
| `npm test` | Chạy toàn bộ test (Vitest) |
| `npm test -- <tên file hoặc thư mục>` | Chạy một phần test |
| `npm run lint` | Lint bằng Biome |
| `npm run typecheck` | Kiểm tra kiểu bằng TypeScript |
| `npm run dev` | Chạy API tại http://localhost:3000, tự reload khi sửa code |

## Cấu trúc

- `src/app.ts`: hàm `createApp()` tạo app Express. Đăng ký route mới tại đây.
- `src/server.ts`: khởi động server.
- `tests/`: test Vitest, gọi API qua supertest.
