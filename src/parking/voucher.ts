import type { Vehicle } from './fee'

export type VoucherError = 'INVALID_VOUCHER' | 'VOUCHER_EXPIRED' | 'VOUCHER_NOT_APPLICABLE'

// Hết hạn hết ngày 31/12/2026 giờ VN, xét theo checkOut.
const EXPIRES_AT = Date.parse('2027-01-01T00:00:00+07:00')

// shortcut: mã + hạn cứng trong code, chuyển sang bảng cấu hình khi có thêm mã.
// Trả số tiền giảm, hoặc mã lỗi. voucher === undefined nghĩa là không dùng voucher.
export function applyVoucher(
  voucher: unknown,
  vehicle: Vehicle,
  checkOut: number,
  originalFee: number,
): { discount: number } | { error: VoucherError } {
  if (voucher === undefined) return { discount: 0 }
  const code = typeof voucher === 'string' ? voucher.trim().toUpperCase() : ''
  if (code !== 'GIAM15' && code !== 'OTO25K') return { error: 'INVALID_VOUCHER' }
  if (checkOut >= EXPIRES_AT) return { error: 'VOUCHER_EXPIRED' }
  if (code === 'GIAM15') {
    // 15% làm tròn xuống nghìn, tối đa 30.000đ
    return { discount: Math.min(30_000, Math.floor((originalFee * 15) / 100_000) * 1000) }
  }
  if (vehicle !== 'car') return { error: 'VOUCHER_NOT_APPLICABLE' }
  return { discount: Math.min(25_000, originalFee) }
}
