import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

const fee = (vehicle: unknown, checkIn: unknown, checkOut: unknown) =>
  request(createApp()).post('/parking/fee').send({ vehicle, checkIn, checkOut })

const A = '2026-12-01T08:00:00+07:00'
const plus = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString()
const H = 3_600_000
const M = 60_000

const cases: [string, string, number, number][] = [
  ['R1: xe máy đúng 15 phút → 0đ', 'motorbike', 15 * M, 0],
  ['R1: xe máy 15 phút 1 giây → 5.000đ', 'motorbike', 15 * M + 1000, 5000],
  ['R1: ô tô 15 phút → 0đ', 'car', 15 * M, 0],
  ['R3: ô tô gửi 2 giờ → 25.000đ', 'car', 2 * H, 25000],
  ['R3: ô tô gửi 2 giờ 1 phút → 35.000đ', 'car', 2 * H + M, 35000],
  ['R3: ô tô gửi 5 giờ 30 phút → 65.000đ', 'car', 5 * H + 30 * M, 65000],
  ['R4: ô tô gửi 15 giờ → 150.000đ', 'car', 15 * H, 150000],
  ['R4: ô tô gửi 24 giờ 5 phút → 175.000đ', 'car', 24 * H + 5 * M, 175000],
  ['R4: ô tô gửi 30 giờ → 215.000đ', 'car', 30 * H, 215000],
]

describe('POST /parking/fee', () => {
  for (const [name, v, d, expected] of cases) {
    it(name, async () => {
      const res = await fee(v, A, plus(A, d))
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ originalFee: expected, discount: 0, fee: expected })
    })
  }

  it('R2/R5: xe máy qua 1 đêm giờ VN (UTC) → 15.000đ', async () => {
    const res = await fee('motorbike', '2026-12-01T16:30:00Z', '2026-12-01T17:30:00Z')
    expect(res.body).toEqual({ originalFee: 15000, discount: 0, fee: 15000 })
  })
  it('R5: xe máy không qua đêm giờ VN (UTC) → 5.000đ', async () => {
    const res = await fee('motorbike', '2026-12-01T23:30:00Z', '2026-12-02T00:30:00Z')
    expect(res.body).toEqual({ originalFee: 5000, discount: 0, fee: 5000 })
  })
  it('R2: vào đúng 00:00 không tính mốc → 5.000đ', async () => {
    const res = await fee('motorbike', '2026-12-02T00:00:00+07:00', '2026-12-02T10:00:00+07:00')
    expect(res.body).toEqual({ originalFee: 5000, discount: 0, fee: 5000 })
  })
  it('R2: ra đúng 00:00 có tính mốc → 15.000đ', async () => {
    const res = await fee('motorbike', '2026-12-01T20:00:00+07:00', '2026-12-02T00:00:00+07:00')
    expect(res.body).toEqual({ originalFee: 15000, discount: 0, fee: 15000 })
  })
  it('R5: offset +09:00 đổi về giờ VN', async () => {
    // 2026-12-02T01:30+09:00 = 23:30 VN ngày 1; ra 02:30+09:00 = 00:30 VN ngày 2
    const res = await fee('motorbike', '2026-12-02T01:30:00+09:00', '2026-12-02T02:30:00+09:00')
    expect(res.body).toEqual({ originalFee: 15000, discount: 0, fee: 15000 })
  })

  it('R6: vehicle sai → INVALID_VEHICLE', async () => {
    const res = await fee('truck', A, plus(A, H))
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'INVALID_VEHICLE' })
  })
  it('R6: thiếu vehicle → INVALID_VEHICLE', async () => {
    const res = await fee(undefined, A, plus(A, H))
    expect(res.body).toEqual({ error: 'INVALID_VEHICLE' })
  })
  it('R6: sai cả hai → INVALID_VEHICLE', async () => {
    const res = await fee('truck', 'x', 'y')
    expect(res.body).toEqual({ error: 'INVALID_VEHICLE' })
  })
  for (const [name, i, o] of [
    ['thiếu checkOut', A, undefined],
    ['checkIn không phải chuỗi', 123, plus(A, H)],
    ['không parse được', 'abc', plus(A, H)],
    ['không có múi giờ', '2026-12-01T08:00:00', '2026-12-01T09:00:00'],
    ['checkOut = checkIn', A, A],
    ['checkOut < checkIn', plus(A, H), A],
  ] as [string, unknown, unknown][]) {
    it(`R6: ${name} → INVALID_TIME`, async () => {
      const res = await fee('car', i, o)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_TIME' })
    })
  }
})
