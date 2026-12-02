import { type Vehicle, parkingFee } from './fee'

const VN_OFFSET = 7 * 3_600_000

export const PASS_PRICE: Record<Vehicle, number> = { motorbike: 120_000, car: 1_500_000 }

// R17: "YYYY-MM" → [đầu tháng, đầu tháng sau) theo giờ VN, epoch ms; sai định dạng → null.
export function monthRange(month: unknown): [number, number] | null {
  const m = typeof month === 'string' ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month) : null
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  return [Date.UTC(y, mo - 1, 1) - VN_OFFSET, Date.UTC(y, mo, 1) - VN_OFFSET]
}

// R18: phần ngoài các tháng có vé tính từng đoạn độc lập theo R1–R5.
// R18: phần thời gian ngoài các tháng có vé tính từng đoạn theo R1–R5.
export function feeWithPasses(
  vehicle: Vehicle,
  checkIn: number,
  checkOut: number,
  covered: [number, number][],
): number {
  let fee = 0
  let cur = checkIn
  for (const [s, e] of [...covered].sort((a, b) => a[0] - b[0])) {
    if (e <= cur) continue
    if (s >= checkOut) break
    if (s > cur) fee += parkingFee(vehicle, cur, s)
    cur = Math.max(cur, e)
    if (cur >= checkOut) return fee
  }
  return fee + parkingFee(vehicle, cur, checkOut)
}
