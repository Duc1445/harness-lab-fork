import express from 'express'
import { type PaymentWebhookRequest, parsePayment, verifySignature } from './payments/webhook'
import { type Vehicle, parseIsoWithZone } from './parking/fee'
import { PASS_PRICE, feeWithPasses, monthRange } from './parking/pass'
import { applyVoucher } from './parking/voucher'
import { dailyReport } from './payments/report'

const LOST_TICKET_PENALTY = 200_000

export function createApp(): express.Express {
  const app = express()
  const payments = new Map<string, PaymentWebhookRequest>()
  const passes: { plate: string; vehicle: Vehicle; month: string }[] = []

  // Đăng ký trước express.json(): R7 cần raw body đúng từng byte.
  app.post('/parking/payments/webhook', express.raw({ type: () => true }), (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    // R10: đọc secret lúc xử lý request
    if (!verifySignature(raw, process.env.PAYMENT_WEBHOOK_SECRET, req.get('X-Signature'))) {
      res.status(401).json({ error: 'INVALID_SIGNATURE' })
      return
    }
    const payment = parsePayment(raw)
    if (!payment) {
      res.status(400).json({ error: 'INVALID_PAYLOAD' })
      return
    }
    const duplicate = payments.has(payment.payment_id)
    if (!duplicate) payments.set(payment.payment_id, payment)
    res.json({ received: true, duplicate })
  })

  app.use(express.json())

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.post('/parking/fee', (req, res) => {
    const { vehicle, checkIn, checkOut } = req.body ?? {}
    if (vehicle !== 'motorbike' && vehicle !== 'car') {
      res.status(400).json({ error: 'INVALID_VEHICLE' })
      return
    }
    if (req.body.plate !== undefined && !(typeof req.body.plate === 'string' && req.body.plate.trim())) {
      res.status(400).json({ error: 'INVALID_PLATE' })
      return
    }
    const inMs = parseIsoWithZone(checkIn)
    const outMs = parseIsoWithZone(checkOut)
    if (inMs === null || outMs === null || outMs <= inMs) {
      res.status(400).json({ error: 'INVALID_TIME' })
      return
    }
    const { plate, lostTicket } = req.body
    if (plate !== undefined && !(typeof plate === 'string' && plate.trim())) {
      res.status(400).json({ error: 'INVALID_PLATE' })
      return
    }
    if (lostTicket !== undefined && typeof lostTicket !== 'boolean') {
      res.status(400).json({ error: 'INVALID_LOST_TICKET' })
      return
    }
    // R18: các tháng có vé của biển số này được miễn phí
    const key = typeof plate === 'string' ? plate.trim().toUpperCase() : null
    const covered = passes
      .filter((p) => p.plate === key && p.vehicle === vehicle)
      .map((p) => monthRange(p.month) as [number, number])
    const baseFee = feeWithPasses(vehicle, inMs, outMs, covered)
    // R19: phạt cộng vào phí gốc, voucher chỉ tính trên phí gửi
    // R19: phạt cộng vào phí gốc, voucher chỉ tính trên phần phí gửi
    const originalFee = baseFee + (lostTicket ? LOST_TICKET_PENALTY : 0)
    const v = applyVoucher(req.body.voucher, vehicle, outMs, baseFee)
    if ('error' in v) {
      res.status(400).json({ error: v.error })
      return
    }
    res.json({ originalFee, discount: v.discount, fee: originalFee - v.discount })
  })

  app.post('/parking/passes', (req, res) => {
    const { vehicle, plate, month } = req.body ?? {}
    const err =
      vehicle !== 'motorbike' && vehicle !== 'car'
        ? 'INVALID_VEHICLE'
        : !(typeof plate === 'string' && plate.trim())
          ? 'INVALID_PLATE'
          : !monthRange(month)
            ? 'INVALID_MONTH'
            : null
    if (err) {
      res.status(400).json({ error: err })
      return
    }
    const key = plate.trim().toUpperCase()
    if (passes.some((p) => p.plate === key && p.vehicle === vehicle && p.month === month)) {
      res.status(400).json({ error: 'PASS_EXISTS' })
      return
    }
    passes.push({ plate: key, vehicle, month })
    res.status(201).json({ plate: key, vehicle, month, price: PASS_PRICE[vehicle as Vehicle] })
  })

  app.get('/parking/reports/daily', (req, res) => {
    const report = dailyReport(payments.values(), req.query.date)
    if (!report) {
      res.status(400).json({ error: 'INVALID_DATE' })
      return
    }
    res.json(report)
  })

  return app
}
