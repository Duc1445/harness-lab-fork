import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

type Body = Record<string, unknown>
type Agent = ReturnType<typeof request>

const PLATE = '51A-12345'
const pass = (a: Agent, b: Body) => a.post('/parking/passes').send(b)
const fee = (a: Agent, b: Body) => a.post('/parking/fee').send(b)

async function agentWith(...passes: Body[]): Promise<Agent> {
  const a = request(createApp())
  for (const p of passes) expect((await pass(a, p)).status).toBe(201)
  return a
}

const T12 = (vehicle: string, plate = PLATE) => ({ plate, vehicle, month: '2026-12' })

describe('R17 – đăng ký vé tháng', () => {
  it('R17: P1 ô tô 2026-12 → 201, giá 1.500.000đ', async () => {
    const res = await pass(request(createApp()), T12('car'))
    expect([res.status, res.body]).toEqual([201, { ...T12('car'), price: 1_500_000 }])
  })
  it('R17: P2 xe máy, biển số có khoảng trắng + chữ thường → chuẩn hóa, giá 120.000đ', async () => {
    const res = await pass(request(createApp()), { ...T12('motorbike'), plate: ' 59x1-99999 ' })
    expect([res.status, res.body]).toEqual([201, { ...T12('motorbike', '59X1-99999'), price: 120_000 }])
  })
  it('R17: P3 đăng ký trùng biển + loại xe + tháng → 400 PASS_EXISTS', async () => {
    const a = await agentWith(T12('car'))
    const res = await pass(a, T12('car'))
    expect([res.status, res.body]).toEqual([400, { error: 'PASS_EXISTS' }])
  })
  it('R17: P4 cùng biển số, tháng khác → 201', async () => {
    const a = await agentWith(T12('car'))
    expect((await pass(a, { ...T12('car'), month: '2027-01' })).status).toBe(201)
  })
  it('R17: P5 cùng biển số + tháng, khác loại xe → 201, giá 120.000đ', async () => {
    const a = await agentWith(T12('car'))
    const res = await pass(a, T12('motorbike'))
    expect([res.status, res.body.price]).toEqual([201, 120_000])
  })
  it('R17: P6 vehicle sai → 400 INVALID_VEHICLE', async () => {
    const res = await pass(request(createApp()), T12('bus'))
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_VEHICLE' }])
  })
  it('R17: P7 plate rỗng sau trim → 400 INVALID_PLATE', async () => {
    const res = await pass(request(createApp()), T12('car', '  '))
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_PLATE' }])
  })
  it.each(['2026-13', '2026-1'])('R17: P8 month %s → 400 INVALID_MONTH', async (month) => {
    const res = await pass(request(createApp()), { ...T12('car'), month })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_MONTH' }])
  })
  it('R17: P9 sai cả vehicle lẫn month → 400 INVALID_VEHICLE', async () => {
    const res = await pass(request(createApp()), { plate: PLATE, vehicle: 'x', month: 'x' })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_VEHICLE' }])
  })
  it('R17: mỗi lần createApp() là kho vé mới', async () => {
    await pass(request(createApp()), T12('car'))
    expect((await pass(request(createApp()), T12('car'))).status).toBe(201)
  })
})

describe('R18 – phí có vé tháng', () => {
  const T11 = { ...T12('car'), month: '2026-11' }
  const stay = (checkIn: string, checkOut: string) => ({ checkIn, checkOut })
  const cases: [string, Body[], string, string | undefined, string, string, number][] = [
    ['V1 ô tô nằm trong tháng → 0đ', [T12('car')], 'car', PLATE, '2026-12-05T08:00:00+07:00', '2026-12-06T20:00:00+07:00', 0],
    ['V2 xe máy ra khỏi tháng 8 giờ, mốc 00:00 là đầu đoạn → 5.000đ', [T12('motorbike')], 'motorbike', PLATE, '2026-12-31T20:00:00+07:00', '2027-01-01T08:00:00+07:00', 5000],
    ['V3 ô tô vào trước tháng 2 giờ → 25.000đ', [T12('car')], 'car', PLATE, '2026-11-30T22:00:00+07:00', '2026-12-01T03:00:00+07:00', 25000],
    ['V4 đoạn ngoài tháng 10 phút → 0đ', [T12('car')], 'car', PLATE, '2026-11-30T23:50:00+07:00', '2026-12-01T03:00:00+07:00', 0],
    ['V5 đoạn ngoài tháng đúng 15 phút → 0đ', [T12('car')], 'car', PLATE, '2026-11-30T23:45:00+07:00', '2026-12-01T03:00:00+07:00', 0],
    ['V6 đoạn ngoài tháng 30 phút → 25.000đ', [T12('car')], 'car', PLATE, '2026-11-30T23:30:00+07:00', '2026-12-01T03:00:00+07:00', 25000],
    ['V7 xe máy đoạn ngoài tháng 20 phút → 5.000đ', [T12('motorbike')], 'motorbike', PLATE, '2026-12-31T23:30:00+07:00', '2027-01-01T00:20:00+07:00', 5000],
    ['V8 hai vé T11 + T12 liền nhau → 0đ', [T11, T12('car')], 'car', PLATE, '2026-11-30T12:00:00+07:00', '2026-12-01T12:00:00+07:00', 0],
    ['V9 xe máy cắt tháng hai đầu → 15.000 + 5.000 = 20.000đ', [T12('motorbike')], 'motorbike', PLATE, '2026-11-30T10:00:00+07:00', '2027-01-01T10:00:00+07:00', 20000],
    ['V10 tháng tính theo giờ VN: 17:00Z đã là 00:00 ngày 1/12 → 0đ', [T12('car')], 'car', PLATE, '2026-11-30T17:00:00Z', '2026-11-30T20:00:00Z', 0],
    ['V11 không gửi plate → tính thường 25.000đ', [T12('car')], 'car', undefined, '2026-12-05T08:00:00+07:00', '2026-12-05T10:00:00+07:00', 25000],
    ['V12 vé của biển số khác → 25.000đ', [T12('car', '30A-00000')], 'car', PLATE, '2026-12-05T08:00:00+07:00', '2026-12-05T10:00:00+07:00', 25000],
    ['V13 vé của xe máy cùng biển số, gửi ô tô → 25.000đ', [T12('motorbike')], 'car', PLATE, '2026-12-05T08:00:00+07:00', '2026-12-05T10:00:00+07:00', 25000],
  ]
  it.each(cases)('R18: %s', async (_n, passes, vehicle, plate, checkIn, checkOut, want) => {
    const a = await agentWith(...passes)
    const res = await fee(a, { vehicle, ...(plate === undefined ? {} : { plate }), ...stay(checkIn, checkOut) })
    expect([res.status, res.body.originalFee]).toEqual([200, want])
  })

  it('R18: V14 plate rỗng → 400 INVALID_PLATE', async () => {
    const res = await fee(request(createApp()), { vehicle: 'car', plate: '', ...stay('2026-12-05T08:00:00+07:00', '2026-12-05T10:00:00+07:00') })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_PLATE' }])
  })
  it('R18: plate chuẩn hóa khi tra vé (chữ thường + khoảng trắng vẫn khớp)', async () => {
    const a = await agentWith(T12('car'))
    const res = await fee(a, { vehicle: 'car', plate: ' 51a-12345 ', ...stay('2026-12-05T08:00:00+07:00', '2026-12-06T08:00:00+07:00') })
    expect(res.body.originalFee).toBe(0)
  })
})
