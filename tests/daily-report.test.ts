import { createHmac } from 'node:crypto'
import request from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

type App = ReturnType<typeof createApp>
const SECRET = 'test-secret'
beforeAll(() => {
  process.env.PAYMENT_WEBHOOK_SECRET = SECRET
})

function pay(app: App, id: string, paid_at: string, status = 'SUCCESS', amount = 10000) {
  const raw = JSON.stringify({ payment_id: id, ticket_id: 't1', amount, status, paid_at })
  const sig = createHmac('sha256', SECRET).update(raw).digest('hex')
  return request(app).post('/parking/payments/webhook').set('X-Signature', sig).send(raw)
}
const report = (app: App, date?: string) => request(app).get('/parking/reports/daily').query(date ? { date } : {})
const D = '2026-12-02'

describe('R20 – doanh thu theo ngày', () => {
  it.each([
    ['D1 00:00 VN đầu ngày (17:00Z hôm trước) → tính', '2026-12-01T17:00:00Z', 'SUCCESS', 10000, 1],
    ['D2 23:59:59 VN cuối ngày → tính', '2026-12-02T16:59:59Z', 'SUCCESS', 10000, 1],
    ['D3 00:00 VN ngày sau → không tính', '2026-12-02T17:00:00Z', 'SUCCESS', 0, 0],
    ['D4 23:59:59 VN ngày trước → không tính', '2026-12-01T16:59:59Z', 'SUCCESS', 0, 0],
    ['D5 paid_at offset +07:00 → tính', '2026-12-02T09:00:00+07:00', 'SUCCESS', 10000, 1],
    ['D6 FAILED → không tính', '2026-12-02T03:00:00Z', 'FAILED', 0, 0],
  ])('R20: %s', async (_n, paid_at, status, total, count) => {
    const app = createApp()
    expect((await pay(app, 'p1', paid_at, status)).status).toBe(200)
    const res = await report(app, D)
    expect([res.status, res.body]).toEqual([200, { date: D, total, count }])
  })

  it('R20: D7 gửi 2 lần cùng payment_id → chỉ cộng 1 lần (R9)', async () => {
    const app = createApp()
    await pay(app, 'p1', '2026-12-02T03:00:00Z')
    await pay(app, 'p1', '2026-12-02T03:00:00Z')
    expect((await report(app, D)).body).toEqual({ date: D, total: 10000, count: 1 })
  })
  it('R20: D8 payment_id trùng, lần 1 FAILED lần 2 SUCCESS → không tính (kho giữ bản đầu)', async () => {
    const app = createApp()
    await pay(app, 'p1', '2026-12-02T03:00:00Z', 'FAILED')
    await pay(app, 'p1', '2026-12-02T03:00:00Z', 'SUCCESS')
    expect((await report(app, D)).body).toEqual({ date: D, total: 0, count: 0 })
  })
  it('R20: D9 không có giao dịch → total 0, count 0', async () => {
    const res = await report(createApp(), D)
    expect([res.status, res.body]).toEqual([200, { date: D, total: 0, count: 0 }])
  })
  it('R20: D10 hai giao dịch 10.000 và 5.000 → total 15.000, count 2', async () => {
    const app = createApp()
    await pay(app, 'p1', '2026-12-02T03:00:00Z')
    await pay(app, 'p2', '2026-12-02T04:00:00Z', 'SUCCESS', 5000)
    expect((await report(app, D)).body).toEqual({ date: D, total: 15000, count: 2 })
  })
})

describe('R21 – kiểm date', () => {
  it.each([
    ['thiếu date', undefined],
    ['sai định dạng 02-12-2026', '02-12-2026'],
    ['ngày không có thật 2026-02-30', '2026-02-30'],
  ])('R21: D11 %s → 400 INVALID_DATE', async (_n, date) => {
    const res = await report(createApp(), date)
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_DATE' }])
  })
})
