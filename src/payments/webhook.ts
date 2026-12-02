import { createHmac, timingSafeEqual } from 'node:crypto'
import { parseIsoWithZone } from '../parking/fee'

// Kiểu theo docs/spec.md R8. contracts/api.ts chưa có kiểu này và không được sửa.
export interface PaymentWebhookRequest {
  payment_id: string
  ticket_id: string
  amount: number
  status: 'SUCCESS' | 'FAILED'
  paid_at: string
}

/** R7: HMAC-SHA256 hex chữ thường của raw body; thiếu secret hoặc header → false. */
export function verifySignature(raw: Buffer, secret: string | undefined, header: unknown): boolean {
  if (!secret || typeof header !== 'string') return false
  const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'))
  const got = Buffer.from(header)
  return got.length === expected.length && timingSafeEqual(got, expected)
}

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/** R8: trả payload hợp lệ hoặc null. */
export function parsePayment(raw: Buffer): PaymentWebhookRequest | null {
  let b: Record<string, unknown>
  try {
    b = JSON.parse(raw.toString('utf8'))
  } catch {
    return null
  }
  if (typeof b !== 'object' || b === null || Array.isArray(b)) return null
  const { payment_id, ticket_id, amount, status, paid_at } = b
  if (!nonEmpty(payment_id) || !nonEmpty(ticket_id)) return null
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) return null
  if (status !== 'SUCCESS' && status !== 'FAILED') return null
  if (parseIsoWithZone(paid_at) === null) return null
  return { payment_id, ticket_id, amount, status, paid_at: paid_at as string }
}
