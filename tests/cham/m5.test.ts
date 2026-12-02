import { createHmac } from 'node:crypto'
import request from 'supertest'
import { beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'

type Body = Record<string, unknown>
const SECRET = 'test-secret'
beforeAll(() => {
  process.env.PAYMENT_WEBHOOK_SECRET = SECRET
})

const fee = (agent: ReturnType<typeof request>, b: Body) => agent.post('/parking/fee').send(b)
const pass = (app: ReturnType<typeof createApp>, b: Body) => request(app).post('/parking/passes').send(b)

function pay(app: ReturnType<typeof createApp>, id: string, paid_at: string, status = 'SUCCESS', amount = 10000) {
  const raw = JSON.stringify({ payment_id: id, ticket_id: 't1', amount, status, paid_at })
  const sig = createHmac('sha256', SECRET).update(raw).digest('hex')
  return request(app).post('/parking/payments/webhook').set('X-Signature', sig).send(raw)
}

async function withPasses(...ps: Body[]) {
  const app = createApp()
  for (const p of ps) expect((await pass(app, p)).status).toBe(201)
  return request(app)
}

const dec = { plate: '51A-12345', vehicle: 'car', month: '2026-12' }
const bike = { plate: '59X1-99999', vehicle: 'motorbike', month: '2026-12' }

describe('R17 – đăng ký vé tháng', () => {
  it('R17: ô tô → 201, giá 1.500.000đ', async () => {
    const res = await pass(createApp(), dec)
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ ...dec, price: 1_500_000 })
  })
  it('R17: xe máy → giá 120.000đ, biển số được trim + viết hoa', async () => {
    const res = await pass(createApp(), { ...bike, plate: ' 59x1-99999 ' })
    expect(res.body).toEqual({ ...bike, price: 120_000 })
  })
  it('R17: đăng ký trùng biển + loại xe + tháng → 400 PASS_EXISTS', async () => {
    const app = createApp()
    await pass(app, dec)
    const res = await pass(app, dec)
    expect([res.status, res.body]).toEqual([400, { error: 'PASS_EXISTS' }])
  })
  it('R17: mỗi lần createApp() là kho mới', async () => {
    await pass(createApp(), dec)
    expect((await pass(createApp(), dec)).status).toBe(201)
  })
  it.each([
    ['vehicle sai', { ...dec, vehicle: 'bus' }, 'INVALID_VEHICLE'],
    ['plate rỗng', { ...dec, plate: '  ' }, 'INVALID_PLATE'],
    ['month tháng 13', { ...dec, month: '2026-13' }, 'INVALID_MONTH'],
    ['month sai định dạng', { ...dec, month: '2026-1' }, 'INVALID_MONTH'],
    ['sai cả vehicle lẫn month → vehicle trước', { ...dec, vehicle: 'x', month: 'x' }, 'INVALID_VEHICLE'],
  ])('R17: %s → 400', async (_n, body, error) => {
    const res = await pass(createApp(), body)
    expect([res.status, res.body]).toEqual([400, { error }])
  })
})

describe('R18 – vé tháng trên /parking/fee', () => {
  it.each([
    ['#1 ô tô nằm trọn trong tháng → 0đ', [dec], 'car', '2026-12-05T08:00:00+07:00', '2026-12-06T20:00:00+07:00', 0],
    ['#2 xe máy ra khỏi tháng 8 giờ → 5.000đ', [bike], 'motorbike', '2026-12-31T20:00:00+07:00', '2027-01-01T08:00:00+07:00', 5000],
    ['#3 ô tô vào trước tháng 2 giờ → 25.000đ', [dec], 'car', '2026-11-30T22:00:00+07:00', '2026-12-01T03:00:00+07:00', 25000],
    ['#4 đoạn ngoài tháng 10 phút → 0đ (R1)', [dec], 'car', '2026-11-30T23:50:00+07:00', '2026-12-01T03:00:00+07:00', 0],
    ['#5 xe máy đoạn ngoài 20 phút, mốc 00:00 là đầu đoạn → 5.000đ', [bike], 'motorbike', '2026-12-31T23:30:00+07:00', '2027-01-01T00:20:00+07:00', 5000],
    ['#6 hai vé T11 + T12 liền nhau → 0đ', [{ ...dec, month: '2026-11' }, dec], 'car', '2026-11-30T12:00:00+07:00', '2026-12-01T12:00:00+07:00', 0],
    ['#7 vé của xe khác loại → tính thường 25.000đ', [bike], 'car', '2026-12-05T08:00:00+07:00', '2026-12-05T10:00:00+07:00', 25000],
  ] as [string, Body[], string, string, string, number][])('R18: %s', async (_n, ps, vehicle, checkIn, checkOut, want) => {
    const app = await withPasses(...ps)
    const plate = (ps[0] as { plate: string }).plate
    const res = await fee(app, { vehicle, plate, checkIn, checkOut })
    expect([res.status, res.body.originalFee]).toEqual([200, want])
  })

  it('R18: vé của biển số khác → tính thường', async () => {
    const app = await withPasses(dec)
    const res = await fee(app, { vehicle: 'car', plate: '30A-00000', checkIn: '2026-12-05T08:00:00+07:00', checkOut: '2026-12-05T10:00:00+07:00' })
    expect(res.body.originalFee).toBe(25000)
  })
  it('R18: vé tháng tính theo giờ VN, 2026-11-30T17:00:00Z đã là 12-01 → 0đ', async () => {
    const app = await withPasses(dec)
    const res = await fee(app, { vehicle: 'car', plate: dec.plate, checkIn: '2026-11-30T17:00:00Z', checkOut: '2026-11-30T20:00:00Z' })
    expect(res.body.originalFee).toBe(0)
  })
  it('R18: plate rỗng → 400 INVALID_PLATE', async () => {
    const res = await fee(request(createApp()), { vehicle: 'car', plate: '', checkIn: '2026-12-05T08:00:00+07:00', checkOut: '2026-12-05T10:00:00+07:00' })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_PLATE' }])
  })
})

describe('R19 – mất vé', () => {
  const base = { vehicle: 'car', checkIn: '2026-12-01T08:00:00+07:00', checkOut: '2026-12-01T13:30:00+07:00' }
  it.each([
    ['#1 ô tô 5h30 → 265.000đ', { ...base, lostTicket: true }, [265000, 0, 265000]],
    ['#2 + GIAM15 → giảm 9.000đ, không tính trên phạt', { ...base, lostTicket: true, voucher: 'GIAM15' }, [265000, 9000, 256000]],
    ['#3 + OTO25K → giảm 25.000đ', { ...base, lostTicket: true, voucher: 'OTO25K' }, [265000, 25000, 240000]],
    ['#4 xe máy 10 phút (R1 miễn) vẫn phạt 200.000đ', { vehicle: 'motorbike', checkIn: base.checkIn, checkOut: '2026-12-01T08:10:00+07:00', lostTicket: true }, [200000, 0, 200000]],
    ['#5 lostTicket:false → không phạt', { ...base, lostTicket: false }, [65000, 0, 65000]],
  ] as [string, Body, number[]][])('R19: %s', async (_n, body, [o, d, f]) => {
    const res = await fee(request(createApp()), body)
    expect([res.status, res.body]).toEqual([200, { originalFee: o, discount: d, fee: f }])
  })
  it('R19: OTO25K trên phí gốc 0đ → giảm 0, không trừ vào tiền phạt', async () => {
    const res = await fee(request(createApp()), { vehicle: 'car', checkIn: base.checkIn, checkOut: '2026-12-01T08:10:00+07:00', lostTicket: true, voucher: 'OTO25K' })
    expect(res.body).toEqual({ originalFee: 200000, discount: 0, fee: 200000 })
  })
  it('R19: có vé tháng + mất vé → phí gốc 0 + phạt 200.000đ', async () => {
    const app = await withPasses(dec)
    const res = await fee(app, { vehicle: 'car', plate: dec.plate, checkIn: '2026-12-05T08:00:00+07:00', checkOut: '2026-12-06T08:00:00+07:00', lostTicket: true })
    expect(res.body.fee).toBe(200000)
  })
  it('R19: lostTicket không phải boolean → 400 INVALID_LOST_TICKET', async () => {
    const res = await fee(request(createApp()), { ...base, lostTicket: 'true' })
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_LOST_TICKET' }])
  })
})

describe('R20/R21 – báo cáo doanh thu theo ngày', () => {
  const report = (app: ReturnType<typeof createApp>, date?: string) =>
    request(app).get('/parking/reports/daily').query(date ? { date } : {})
  const D = '2026-12-02'

  it.each([
    ['#1 đúng 00:00 VN đầu ngày → tính', '2026-12-01T17:00:00Z', 'SUCCESS', 10000],
    ['#2 23:59:59 VN cuối ngày → tính', '2026-12-02T16:59:59Z', 'SUCCESS', 10000],
    ['#3 00:00 VN ngày sau → không tính', '2026-12-02T17:00:00Z', 'SUCCESS', 0],
    ['#4 23:59:59 VN ngày trước → không tính', '2026-12-01T16:59:59Z', 'SUCCESS', 0],
    ['#5 FAILED → không tính', '2026-12-02T03:00:00Z', 'FAILED', 0],
    ['#7 paid_at offset +07:00 → tính', '2026-12-02T09:00:00+07:00', 'SUCCESS', 10000],
  ])('R20: %s', async (_n, paid_at, status, total) => {
    const app = createApp()
    expect((await pay(app, 'p1', paid_at, status)).status).toBe(200)
    const res = await report(app, D)
    expect([res.status, res.body.total]).toEqual([200, total])
  })

  it('R20: #6 gửi trùng payment_id → chỉ cộng 1 lần (R9)', async () => {
    const app = createApp()
    await pay(app, 'p1', '2026-12-02T03:00:00Z')
    await pay(app, 'p1', '2026-12-02T03:00:00Z')
    await pay(app, 'p2', '2026-12-02T04:00:00Z', 'SUCCESS', 5000)
    const res = await report(app, D)
    expect(res.body).toEqual({ date: D, total: 15000, count: 2 })
  })
  it('R20: ngày không có giao dịch → total 0, count 0', async () => {
    const res = await report(createApp(), D)
    expect(res.body).toEqual({ date: D, total: 0, count: 0 })
  })
  it.each([
    ['thiếu date', undefined],
    ['sai định dạng', '02-12-2026'],
    ['ngày không có thật', '2026-02-30'],
  ])('R21: %s → 400 INVALID_DATE', async (_n, date) => {
    const res = await report(createApp(), date)
    expect([res.status, res.body]).toEqual([400, { error: 'INVALID_DATE' }])
  })
})
