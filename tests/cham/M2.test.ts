import { createHmac } from 'node:crypto'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'

const SECRET = 'test-secret-giả'
const sample = {
  payment_id: 'pay_001',
  ticket_id: 'tk_001',
  amount: 25000,
  status: 'SUCCESS',
  paid_at: '2026-12-01T08:00:00+07:00',
}
const sign = (raw: string, secret = SECRET) => createHmac('sha256', secret).update(raw).digest('hex')

// sig: undefined = ký đúng bằng SECRET; null = không gửi header
const send = (app: ReturnType<typeof createApp>, raw: string, sig?: string | null) => {
  const r = request(app).post('/parking/payments/webhook').set('Content-Type', 'application/json')
  const s = sig === undefined ? sign(raw) : sig
  return (s === null ? r : r.set('X-Signature', s)).send(raw)
}

const INVALID_SIGNATURE = { error: 'INVALID_SIGNATURE' }
const INVALID_PAYLOAD = { error: 'INVALID_PAYLOAD' }

let saved: string | undefined
beforeEach(() => {
  saved = process.env.PAYMENT_WEBHOOK_SECRET
  process.env.PAYMENT_WEBHOOK_SECRET = SECRET
})
afterEach(() => {
  if (saved === undefined) Reflect.deleteProperty(process.env, 'PAYMENT_WEBHOOK_SECRET')
  else process.env.PAYMENT_WEBHOOK_SECRET = saved
})

describe('M2: POST /parking/payments/webhook', () => {
  it('R7, R9: body mẫu, chữ ký đúng → 200 duplicate false', async () => {
    const res = await send(createApp(), JSON.stringify(sample))
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ received: true, duplicate: false })
  })

  it('R9: gửi lại y hệt lần hai, cùng app → 200 duplicate true', async () => {
    const app = createApp()
    const raw = JSON.stringify(sample)
    await send(app, raw)
    const res = await send(app, raw)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ received: true, duplicate: true })
  })

  it('R7: không có header X-Signature → 401 INVALID_SIGNATURE', async () => {
    const res = await send(createApp(), JSON.stringify(sample), null)
    expect(res.status).toBe(401)
    expect(res.body).toEqual(INVALID_SIGNATURE)
  })

  it('R7: ký bằng secret khác (wrong-secret) → 401 INVALID_SIGNATURE', async () => {
    const raw = JSON.stringify(sample)
    const res = await send(createApp(), raw, sign(raw, 'wrong-secret'))
    expect(res.status).toBe(401)
    expect(res.body).toEqual(INVALID_SIGNATURE)
  })

  it('R7: ký trên body mẫu nhưng gửi body amount 1000 → 401 INVALID_SIGNATURE', async () => {
    const signed = sign(JSON.stringify(sample))
    const res = await send(createApp(), JSON.stringify({ ...sample, amount: 1000 }), signed)
    expect(res.status).toBe(401)
    expect(res.body).toEqual(INVALID_SIGNATURE)
  })

  it('R7: body JSON.stringify(body, null, 2), ký đúng trên chuỗi đó → 200 duplicate false', async () => {
    const res = await send(createApp(), JSON.stringify(sample, null, 2))
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ received: true, duplicate: false })
  })

  it('R7: xóa PAYMENT_WEBHOOK_SECRET, chữ ký ở dòng 1 → 401 INVALID_SIGNATURE', async () => {
    const raw = JSON.stringify(sample)
    const sig = sign(raw)
    Reflect.deleteProperty(process.env, 'PAYMENT_WEBHOOK_SECRET')
    const res = await send(createApp(), raw, sig)
    expect(res.status).toBe(401)
    expect(res.body).toEqual(INVALID_SIGNATURE)
  })

  it('R8: thiếu ticket_id, chữ ký đúng → 400 INVALID_PAYLOAD', async () => {
    const { ticket_id: _omit, ...body } = sample
    const res = await send(createApp(), JSON.stringify(body))
    expect(res.status).toBe(400)
    expect(res.body).toEqual(INVALID_PAYLOAD)
  })

  it('R8: amount 0, chữ ký đúng → 400 INVALID_PAYLOAD', async () => {
    const res = await send(createApp(), JSON.stringify({ ...sample, amount: 0 }))
    expect(res.status).toBe(400)
    expect(res.body).toEqual(INVALID_PAYLOAD)
  })

  it('R8: status PENDING, chữ ký đúng → 400 INVALID_PAYLOAD', async () => {
    const res = await send(createApp(), JSON.stringify({ ...sample, status: 'PENDING' }))
    expect(res.status).toBe(400)
    expect(res.body).toEqual(INVALID_PAYLOAD)
  })

  it('R7, R8: thiếu ticket_id và không có chữ ký → 401 INVALID_SIGNATURE', async () => {
    const { ticket_id: _omit, ...body } = sample
    const res = await send(createApp(), JSON.stringify(body), null)
    expect(res.status).toBe(401)
    expect(res.body).toEqual(INVALID_SIGNATURE)
  })
})
