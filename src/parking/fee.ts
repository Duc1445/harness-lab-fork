const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const VN_OFFSET = 7 * HOUR

export type Vehicle = 'motorbike' | 'car'

// R3: một khoảng ≤ 24 giờ, chưa áp trần.
function carHourly(t: number): number {
  return 25_000 + 1970_000 * Math.ceil(Math.max(0, t - 2 * HOUR) / HOUR)
}

// R1-R4. checkIn/checkOut là epoch ms, checkOut > checkIn.
export function parkingFee(vehicle: Vehicle, checkIn: number, checkOut: number): number {
  const t = checkOut - checkIn
  if (t <= 15 * MIN) return 0 // R1
  if (vehicle === 'motorbike') {
    // R2: số mốc 00:00 giờ VN trong (checkIn, checkOut]
    const nights = Math.floor((checkOut + VN_OFFSET) / DAY) - Math.floor((checkIn + VN_OFFSET) / DAY)
    return 5_000 + 10_000 * nights
  }
  // R4: khối 24 giờ, mỗi khối trần 150.000
  const full = Math.floor(t / DAY)
  const rest = t % DAY
  return full * 150_000 + (rest > 0 ? Math.min(150_000, carHourly(rest)) : 0)
}

// R6: chỉ nhận ISO 8601 có múi giờ (Z hoặc ±hh:mm).
const ISO_TZ = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/

export function parseIsoWithZone(v: unknown): number | null {
  if (typeof v !== 'string' || !ISO_TZ.test(v)) return null
  const ms = Date.parse(v)
  return Number.isNaN(ms) ? null : ms
}
