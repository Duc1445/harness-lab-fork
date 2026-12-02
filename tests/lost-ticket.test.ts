import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

type Body = Record<string, unknown>

const fee = (a: ReturnType<typeof request>, b: Body) => a.post('/parking/fee').send(b)

const IN = '2026-12-01T08:00:00+07:00'
const car5h30 = { vehicle: 'car', checkIn: IN, checkOut: '2026-12-01T13:30:00+07:00' } // phí gửi 65.000
const bike10m = { vehicle: 'motorbike', checkIn: IN, checkOut: '2026-12-01T08:10:00+07:00' } // R1 → 0
const car10m = { vehicle: 'car', checkIn: IN, checkOut: '2026-12-01T08:10:00+07:00' }

describe('R19 – mất vé', () => {
  const ok: [string, Body, [number, number, number]][] = [
    ['L1 ô tô 5h30 → 265.000đ', { ...car5h30, lostTicket: true }, [265000, 0, 265000]],
    ['L2 + GIAM15 → giảm 9.000đ, không tính trên tiền phạt', { ...car5h30, lostTicket: true, voucher: 'GIAM15' }, [265000, 9000, 256000]],
    ['L3 + OTO25K → giảm 25.000đ', { ...car5h30, lostTicket: true, voucher: 'OTO25K' }, [265000, 25000, 240000]],
    ['L4 xe máy 10 phút (R1 → 0đ) vẫn phạt 200.000đ', { ...bike10m, lostTicket: true }, [200000, 0, 200000]],
    ['L5 ô tô phí gửi 0đ + OTO25K → giảm 0, không trừ vào tiền phạt', { ...car10m, lostTicket: true, voucher: 'OTO25K' }, [200000, 0, 200000]],
    ['L7 lostTicket:false → không phạt', { ...car5h30, lostTicket: false }, [65000, 0, 65000]],
  ]
  it.each(ok)('R19: %s', async (_n, body, [originalFee, discount, f]) => {
    const res = await fee(request(createApp()), body)
    expect([res.status, res.body]).toEqual([200, { originalFee, discount, fee: f }])
  })

  it('R19: L6 có vé tháng, phí gửi 0đ + mất vé → 200.000đ', async () => {
    const a = request(createApp())
    await a.post('/parking/passes').send({ plate: '51A-12345', vehicle: 'car', month: '2026-12' })
    const res = await fee(a, {
      vehicle: 'car',
      plate: '51A-12345',
      checkIn: '2026-12-05T08:00:00+07:00',
      checkOut: '2026-12-06T08:00:00+07:00',
      lostTicket: true,
    })
    expect([res.status, res.body]).toEqual([200, { originalFee: 200000, discount: 0, fee: 200000 }])
  })

  it('R19: L8 lostTicket là chuỗi → 400 INVALID_LOST_TICKET', async () => {
    const res = await fee(request(createApp()), { ...car5h30, lostTicket: 'true' })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_LOST_TICKET' }])
  })
  it('R19: L9 xe máy + OTO25K → 400 VOUCHER_NOT_APPLICABLE', async () => {
    const res = await fee(request(createApp()), { ...car5h30, vehicle: 'motorbike', lostTicket: true, voucher: 'OTO25K' })
    expect([res.status, res.body]).toEqual([400, { error: 'VOUCHER_NOT_APPLICABLE' }])
  })
  it('R19: voucher sai vẫn báo lỗi dù phí gửi 0đ', async () => {
    const res = await fee(request(createApp()), { ...car10m, lostTicket: true, voucher: 'XXX' })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_VOUCHER' }])
  })
  it('R19: thứ tự lỗi → INVALID_TIME trước INVALID_LOST_TICKET', async () => {
    const res = await fee(request(createApp()), { ...car5h30, checkOut: 'x', lostTicket: 1 })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_TIME' }])
  })
})
