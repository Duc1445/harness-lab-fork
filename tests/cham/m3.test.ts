import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'

type Body = Record<string, unknown>

function tinhPhi(body: Body) {
  return request(createApp()).post('/parking/fee').send(body)
}

async function ky200(body: Body, originalFee: number, discount: number, fee: number) {
  const res = await tinhPhi(body)
  expect(res.status).toBe(200)
  expect(res.body).toEqual({ originalFee, discount, fee })
}

async function ky400(body: Body, error: string) {
  const res = await tinhPhi(body)
  expect(res.status).toBe(400)
  expect(res.body).toEqual({ error })
}

const car = 'car'
const bike = 'motorbike'
const in1 = '2026-12-01T08:00:00+07:00'
const out5h30 = '2026-12-01T13:30:00+07:00'

describe('M3 – voucher trên POST /parking/fee', () => {
  it('R11: ô tô 5 giờ 30 phút, không gửi voucher → 65.000đ, giảm 0', () =>
    ky200({ vehicle: car, checkIn: in1, checkOut: out5h30 }, 65000, 0, 65000))

  it('R13: ô tô 5 giờ 30 phút + GIAM15 → giảm 9.000đ', () =>
    ky200({ vehicle: car, checkIn: in1, checkOut: out5h30, voucher: 'GIAM15' }, 65000, 9000, 56000))

  it('R13: xe máy 5.000đ + GIAM15 → giảm 0 (15% làm tròn xuống nghìn)', () =>
    ky200(
      { vehicle: bike, checkIn: in1, checkOut: '2026-12-01T20:00:00+07:00', voucher: 'GIAM15' },
      5000,
      0,
      5000,
    ))

  it('R13, R2: xe máy qua 3 đêm 35.000đ + GIAM15 → giảm 5.000đ', () =>
    ky200(
      {
        vehicle: bike,
        checkIn: '2026-12-01T18:00:00+07:00',
        checkOut: '2026-12-04T07:00:00+07:00',
        voucher: 'GIAM15',
      },
      35000,
      5000,
      30000,
    ))

  it('R13, R12, R4: ô tô 215.000đ + giam15 (chữ thường) → giảm tối đa 30.000đ', () =>
    ky200(
      {
        vehicle: car,
        checkIn: in1,
        checkOut: '2026-12-02T14:00:00+07:00',
        voucher: 'giam15',
      },
      215000,
      30000,
      185000,
    ))

  it('R13, R12: voucher " GIAM15 " có khoảng trắng → vẫn hợp lệ', () =>
    ky200(
      {
        vehicle: car,
        checkIn: in1,
        checkOut: '2026-12-01T10:01:00+07:00',
        voucher: ' GIAM15 ',
      },
      35000,
      5000,
      30000,
    ))

  it('R14: ô tô 25.000đ + OTO25K → giảm 25.000đ, phí 0', () =>
    ky200(
      {
        vehicle: car,
        checkIn: in1,
        checkOut: '2026-12-01T08:16:00+07:00',
        voucher: 'OTO25K',
      },
      25000,
      25000,
      0,
    ))

  it('R16, R1: ô tô gửi đúng 15 phút + OTO25K → phí gốc 0, giảm 0', () =>
    ky200(
      {
        vehicle: car,
        checkIn: in1,
        checkOut: '2026-12-01T08:15:00+07:00',
        voucher: 'OTO25K',
      },
      0,
      0,
      0,
    ))

  it('R14, R4: ô tô 175.000đ + OTO25K → giảm 25.000đ', () =>
    ky200(
      {
        vehicle: car,
        checkIn: in1,
        checkOut: '2026-12-02T08:05:00+07:00',
        voucher: 'OTO25K',
      },
      175000,
      25000,
      150000,
    ))

  it('R14: xe máy + OTO25K → 400 VOUCHER_NOT_APPLICABLE', () =>
    ky400(
      {
        vehicle: bike,
        checkIn: in1,
        checkOut: '2026-12-01T20:00:00+07:00',
        voucher: 'OTO25K',
      },
      'VOUCHER_NOT_APPLICABLE',
    ))

  it('R12: mã không tồn tại GIAM50 → 400 INVALID_VOUCHER', () =>
    ky400(
      { vehicle: car, checkIn: in1, checkOut: out5h30, voucher: 'GIAM50' },
      'INVALID_VOUCHER',
    ))

  it('R12: voucher chuỗi rỗng → 400 INVALID_VOUCHER', () =>
    ky400({ vehicle: car, checkIn: in1, checkOut: out5h30, voucher: '' }, 'INVALID_VOUCHER'))

  it('R15, R5: ra lúc 23:59:59 giờ VN ngày 31/12/2026 → còn hạn', () =>
    ky200(
      {
        vehicle: car,
        checkIn: '2026-12-31T20:00:00+07:00',
        checkOut: '2026-12-31T16:59:59Z',
        voucher: 'GIAM15',
      },
      45000,
      6000,
      39000,
    ))

  it('R15, R5: ra lúc 00:00 giờ VN ngày 01/01/2027 → 400 VOUCHER_EXPIRED', () =>
    ky400(
      {
        vehicle: car,
        checkIn: '2026-12-31T20:00:00+07:00',
        checkOut: '2026-12-31T17:00:00Z',
        voucher: 'GIAM15',
      },
      'VOUCHER_EXPIRED',
    ))

  it('R16: hết hạn kiểm trước khả năng áp dụng (xe máy + OTO25K) → VOUCHER_EXPIRED', () =>
    ky400(
      {
        vehicle: bike,
        checkIn: '2026-12-31T20:00:00+07:00',
        checkOut: '2027-01-01T08:00:00+07:00',
        voucher: 'OTO25K',
      },
      'VOUCHER_EXPIRED',
    ))

  it('R16: loại xe sai kiểm trước voucher → INVALID_VEHICLE', () =>
    ky400(
      { vehicle: 'truck', checkIn: in1, checkOut: out5h30, voucher: 'GIAM50' },
      'INVALID_VEHICLE',
    ))

  it('R16: thời gian sai kiểm trước voucher → INVALID_TIME', () =>
    ky400({ vehicle: car, checkIn: in1, checkOut: 'abc', voucher: 'GIAM50' }, 'INVALID_TIME'))
})
