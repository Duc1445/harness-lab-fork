import { createHmac } from 'node:crypto'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

const SECRET = 'test-secret-giả'
const sign = (raw: string, secret = SECRET) => createHmac('sha256', secret).update(raw).digest('hex')
const body = (o: Record<string, unknown> = {}) =>
  JSON.stringify({
    payment_id: 'p1',
    ticket_id: 't1',
    amount: 25000,
    status: 'SUCCESS',
    paid_at: '2026-12-01T08:00:00+07:00',
    ...o,
  })
const post = (app: ReturnType<typeof createApp>, raw: string, sig: string | null = sign(raw)) => {
  const r = request(app).post('/parking/payments/webhook').set('Content-Type', 'application/json')
  return (sig === null ? r : r.set('X-Signature', sig)).send(raw)
}

let saved: string | undefined
beforeEach(() => {
  saved = process.env.PAYMENT_WEBHOOK_SECRET
  process.env.PAYMENT_WEBHOOK_SECRET = SECRET
})
afterEach(() => {
  if (saved === undefined) Reflect.deleteProperty(process.env, 'PAYMENT_WEBHOOK_SECRET')
  else process.env.PAYMENT_WEBHOOK_SECRET = saved
})

describe('POST /parking/payments/webhook', () => {
  it('R9: lần đầu nhận payment_id → duplicate false', async () => {
    const res = await post(createApp(), body())
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ received: true, duplicate: false })
  })

  it('R9: nhận lại payment_id → duplicate true', async () => {
    const app = createApp()
    await post(app, body())
    const res = await post(app, body({ amount: 1 }))
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ received: true, duplicate: true })
  })

  it('R9: mỗi createApp() có kho mới', async () => {
    await post(createApp(), body())
    expect((await post(createApp(), body())).body.duplicate).toBe(false)
  })

  it('R7: thiếu header → 401 INVALID_SIGNATURE', async () => {
    const res = await post(createApp(), body(), null)
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
  })

  it('R7: sai chữ ký → 401', async () => {
    const res = await post(createApp(), body(), sign(body(), 'khác'))
    expect(res.status).toBe(401)
  })

  it('R7: chữ ký tính trên raw body, khác một byte (khoảng trắng) → 401', async () => {
    const raw = body()
    const res = await post(createApp(), `${raw} `, sign(raw))
    expect(res.status).toBe(401)
  })

  it('R7: raw body có khoảng trắng thừa, ký đúng từng byte → 200', async () => {
    const raw = `{ "payment_id": "p1", "ticket_id": "t1", "amount": 5, "status": "FAILED", "paid_at": "2026-12-01T01:00:00Z" }`
    expect((await post(createApp(), raw)).status).toBe(200)
  })

  it('R7: chữ ký hex chữ hoa → 401', async () => {
    const raw = body()
    expect((await post(createApp(), raw, sign(raw).toUpperCase())).status).toBe(401)
  })

  it('R7/R10: server chưa có secret → 401', async () => {
    Reflect.deleteProperty(process.env, 'PAYMENT_WEBHOOK_SECRET')
    const raw = body()
    const res = await post(createApp(), raw, sign(raw, ''))
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'INVALID_SIGNATURE' })
  })

  it('R7: kiểm chữ ký trước body → body sai + chữ ký sai = 401', async () => {
    const res = await post(createApp(), body({ amount: -1 }), 'sai')
    expect(res.status).toBe(401)
  })

  it('R10: đọc secret lúc xử lý request, đổi secret sau createApp() vẫn có hiệu lực', async () => {
    const app = createApp()
    process.env.PAYMENT_WEBHOOK_SECRET = 'mới'
    const raw = body()
    expect((await post(app, raw, sign(raw, 'mới'))).status).toBe(200)
    expect((await post(app, raw, sign(raw))).status).toBe(401)
  })

  const bad: [string, Record<string, unknown>][] = [
    ['payment_id rỗng', { payment_id: '' }],
    ['payment_id không phải chuỗi', { payment_id: 5 }],
    ['ticket_id rỗng', { ticket_id: '' }],
    ['amount = 0', { amount: 0 }],
    ['amount âm', { amount: -5 }],
    ['amount không nguyên', { amount: 10.5 }],
    ['amount là chuỗi', { amount: '100' }],
    ['status lạ', { status: 'PENDING' }],
    ['paid_at không múi giờ', { paid_at: '2026-12-01T08:00:00' }],
    ['paid_at không phải chuỗi', { paid_at: 123 }],
  ]
  it.each(bad)('R8: %s → 400 INVALID_PAYLOAD', async (_n, o) => {
    const res = await post(createApp(), body(o))
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'INVALID_PAYLOAD' })
  })

  it('R8: thiếu trường → 400 INVALID_PAYLOAD', async () => {
    const raw = JSON.stringify({ payment_id: 'p1' })
    expect((await post(createApp(), raw)).body).toEqual({ error: 'INVALID_PAYLOAD' })
  })

  it('R8: body không phải JSON object, ký đúng → 400 INVALID_PAYLOAD', async () => {
    for (const raw of ['[]', 'null', '{oops']) {
      expect((await post(createApp(), raw)).status).toBe(400)
    }
  })
})
