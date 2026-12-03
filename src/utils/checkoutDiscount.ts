import { roundDisplay, roundSunat } from '@/utils/money'

export type CheckoutDiscountMode = 'percent' | 'amount'

export type LineTaxTotals = {
  subtotal: number
  taxAmount: number
  total: number
}

/** @deprecated Use roundDisplay from @/utils/money */
export function roundMoney(n: number): number {
  return roundDisplay(n)
}

/** Monto de descuento en soles sobre la base imponible (subtotal). */
export function calcCheckoutDiscountAmount(
  rawSubtotal: number,
  mode: CheckoutDiscountMode,
  value: number,
): number {
  const base = roundSunat(Math.max(0, Number(rawSubtotal) || 0))
  if (base <= 0) return 0
  const rawValue = Math.max(0, Number(value) || 0)
  if (mode === 'percent') {
    const pct = Math.min(100, rawValue)
    return roundSunat(base * (pct / 100))
  }
  return roundSunat(Math.min(base, rawValue))
}

/** Reparte descuento global proporcionalmente entre líneas (p. ej. subtotales). */
export function distributeCheckoutDiscountToLines(
  lineBases: number[],
  discountAmount: number,
): number[] {
  const n = lineBases.length
  if (n === 0) return []
  const baseSum = roundSunat(lineBases.reduce((a, t) => a + Math.max(0, t), 0))
  const disc = roundSunat(Math.max(0, Math.min(Number(discountAmount) || 0, baseSum)))
  if (disc <= 0 || baseSum <= 0) return new Array(n).fill(0)

  const result = new Array<number>(n).fill(0)
  let remaining = disc
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      result[i] = roundSunat(remaining)
    } else {
      const share = roundSunat(disc * (Math.max(0, lineBases[i]) / baseSum))
      result[i] = share
      remaining = roundSunat(remaining - share)
    }
  }
  return result
}

/**
 * Factor (1 + IGV) ponderado por la base de cada línea cobrable. Convierte un monto escrito por el
 * cajero (sobre lo que paga el cliente, igual que en Tukifac) en descuento sobre la base imponible,
 * que es lo que reciben el backend y SUNAT. Líneas gratuitas (total 0) no cuentan.
 */
export function checkoutDiscountFactor(lines: LineTaxTotals[]): number {
  let sub = 0
  let tot = 0
  for (const l of lines) {
    if (l.total <= 0.009) continue
    sub += l.subtotal
    tot += l.total
  }
  return sub > 0 && tot >= sub ? tot / sub : 1
}

/**
 * Descuento sobre la base imponible a partir de lo escrito por el cajero.
 * Porcentaje: igual. Monto: se interpreta sobre el TOTAL a pagar (S/ 10 bajan el total S/ 10), como en Tukifac.
 */
export function checkoutDiscountOnBase(
  lines: LineTaxTotals[],
  mode: CheckoutDiscountMode,
  value: number,
): number {
  const rawSubtotal = roundSunat(lines.reduce((a, l) => a + l.subtotal, 0))
  if (mode === 'percent') return calcCheckoutDiscountAmount(rawSubtotal, mode, value)
  return calcCheckoutDiscountAmount(rawSubtotal, 'amount', (Number(value) || 0) / checkoutDiscountFactor(lines))
}

/** Aplica descuento y recalcula IGV/total por línea (alineado con backend restaurante y con Tukifac). */
export function applyCheckoutDiscountToLines(
  lines: LineTaxTotals[],
  mode: CheckoutDiscountMode,
  value: number,
): {
  /** Descuento sobre la base imponible (lo que declara el comprobante y viaja al backend en modo monto). */
  discountAmount: number
  /** Descuento tal como lo ve el cliente (con IGV). */
  discountDisplay: number
  /** Valor a enviar al backend: % tal cual, o monto sobre la base. */
  payloadValue: number
  lines: LineTaxTotals[]
  subtotal: number
  taxAmount: number
  payableTotal: number
} {
  if (lines.length === 0) {
    return { discountAmount: 0, discountDisplay: 0, payloadValue: 0, lines: [], subtotal: 0, taxAmount: 0, payableTotal: 0 }
  }
  const discountAmount = checkoutDiscountOnBase(lines, mode, value)
  const lineDiscounts = distributeCheckoutDiscountToLines(
    lines.map((l) => l.subtotal),
    discountAmount,
  )
  const discountedLines = lines.map((line, i) => {
    const d = lineDiscounts[i] ?? 0
    const newSub = roundSunat(Math.max(0, line.subtotal - d))
    const effRate = line.subtotal > 0 ? line.taxAmount / line.subtotal : 0
    const newTax = roundSunat(newSub * effRate)
    // Línea gratuita (bonificación): base referencial > 0 pero total a pagar 0 → se mantiene en 0.
    const isFreeLine = line.total <= 0.009 && line.subtotal > 0.009
    const newTotal = isFreeLine ? 0 : roundSunat(newSub + newTax)
    return { subtotal: newSub, taxAmount: newTax, total: newTotal }
  })
  const payableTotal = roundSunat(discountedLines.reduce((a, l) => a + l.total, 0))
  const rawPayable = roundSunat(lines.reduce((a, l) => a + l.total, 0))
  return {
    discountAmount,
    discountDisplay: roundSunat(rawPayable - payableTotal),
    payloadValue: mode === 'amount' ? discountAmount : Math.min(100, Math.max(0, Number(value) || 0)),
    lines: discountedLines,
    subtotal: roundSunat(discountedLines.reduce((a, l) => a + l.subtotal, 0)),
    taxAmount: roundSunat(discountedLines.reduce((a, l) => a + l.taxAmount, 0)),
    payableTotal,
  }
}

/** Payload de descuento para POST /sessions/:id/bill (alineado con backend). */
export type RestaurantBillDiscountPayload = {
  discount_mode?: CheckoutDiscountMode
  discount_value?: number
  discount_amount?: number
}

/** Calcula descuento y totales de cobro justo antes de facturar (evita estado desincronizado). */
export function buildRestaurantBillDiscount(
  lines: LineTaxTotals[],
  mode: CheckoutDiscountMode,
  value: number,
  allowDiscount: boolean,
): RestaurantBillDiscountPayload & {
  discountAmount: number
  payableTotal: number
  taxAmount: number
  billingSubtotal: number
} {
  const billingSubtotal = roundSunat(lines.reduce((acc, line) => acc + line.subtotal, 0))
  if (!allowDiscount || value <= 0 || lines.length === 0) {
    const taxAmount = roundSunat(lines.reduce((acc, line) => acc + line.taxAmount, 0))
    const payableTotal = roundSunat(lines.reduce((acc, line) => acc + line.total, 0))
    return {
      discountAmount: 0,
      payableTotal,
      taxAmount,
      billingSubtotal,
    }
  }
  const billing = applyCheckoutDiscountToLines(lines, mode, value)
  const discountAmount = roundSunat(billing.discountAmount)
  return {
    discount_mode: mode,
    discount_value: billing.payloadValue,
    discount_amount: discountAmount > 0 ? discountAmount : undefined,
    discountAmount,
    payableTotal: billing.payableTotal,
    taxAmount: billing.taxAmount,
    billingSubtotal,
  }
}

/** @deprecated Usar applyCheckoutDiscountToLines para totales con IGV correcto. */
export function calcPayableTotal(
  rawSubtotal: number,
  mode: CheckoutDiscountMode,
  value: number,
): number {
  const discount = calcCheckoutDiscountAmount(rawSubtotal, mode, value)
  return roundSunat(Math.max(0, roundSunat(rawSubtotal) - discount))
}
