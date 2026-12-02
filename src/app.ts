import express from 'express'
import { type PaymentWebhookRequest, parsePayment, verifySignature } from './payments/webhook'
import { parkingFee, parseIsoWithZone } from './parking/fee'
import { applyVoucher } from './parking/voucher'

export function createApp(): express.Express {
  const app = express()
  const payments = new Map<string, PaymentWebhookRequest>()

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
    const inMs = parseIsoWithZone(checkIn)
    const outMs = parseIsoWithZone(checkOut)
    if (inMs === null || outMs === null || outMs <= inMs) {
      res.status(400).json({ error: 'INVALID_TIME' })
      return
    }
    const originalFee = parkingFee(vehicle, inMs, outMs)
    const v = applyVoucher(req.body.voucher, vehicle, outMs, originalFee)
    if ('error' in v) {
      res.status(400).json({ error: v.error })
      return
    }
    res.json({ originalFee, discount: v.discount, fee: originalFee - v.discount })
  })

  return app
}
