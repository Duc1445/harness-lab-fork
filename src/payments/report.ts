import { parseIsoWithZone } from '../parking/fee'
import type { PaymentWebhookRequest } from './webhook'

const DAY = 86_400_000

// R21: "YYYY-MM-DD" là ngày lịch có thật → [00:00, 00:00 hôm sau) giờ VN, epoch ms.
// R21: "YYYY-MM-DD" ngày lịch có thật → [00:00, 00:00 hôm sau) giờ VN, epoch ms.
function dayRange(date: unknown): [number, number] | null {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const start = Date.parse(`${date}T00:00:00+07:00`)
  if (Number.isNaN(start) || new Date(start + 7 * 3_600_000).toISOString().slice(0, 10) !== date) return null
  return [start, start + DAY]
}

// R20: cộng amount các webhook SUCCESS có paid_at trong ngày. Kho đã chống trùng (R9).
export function dailyReport(payments: Iterable<PaymentWebhookRequest>, date: unknown) {
  const range = dayRange(date)
  if (!range) return null
  let total = 0
  let count = 0
  for (const p of payments) {
    const t = parseIsoWithZone(p.paid_at)
    if (p.status === 'SUCCESS' && t !== null && t >= range[0] && t < range[1]) {
      total += p.amount
      count++
    }
  }
  return { date, total, count }
}
