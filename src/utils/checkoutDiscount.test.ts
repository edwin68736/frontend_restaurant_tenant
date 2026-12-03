import { describe, expect, it } from 'vitest'
import { applyCheckoutDiscountToLines, buildRestaurantBillDiscount } from '@/utils/checkoutDiscount'

// 2 líneas gravadas con IGV 18 %: total 118 (base 100) y 59 (base 50) → total 177, base 150.
const lines = [
  { subtotal: 100, taxAmount: 18, total: 118 },
  { subtotal: 50, taxAmount: 9, total: 59 },
]

describe('descuento en cobro de Tukichef (igual que Tukifac)', () => {
  it('monto: baja el TOTAL a pagar en ese monto, no la base', () => {
    const r = applyCheckoutDiscountToLines(lines, 'amount', 17.7)
    expect(r.payableTotal).toBe(159.3)
    expect(r.discountDisplay).toBe(17.7)
    expect(r.discountAmount).toBe(15) // sobre la base
    expect(r.payloadValue).toBe(15)
  })
  it('porcentaje: igual sobre base y total', () => {
    const r = applyCheckoutDiscountToLines(lines, 'percent', 10)
    expect(r.payableTotal).toBe(159.3)
    expect(r.payloadValue).toBe(10)
  })
  it('el payload al backend lleva el monto sobre la base', () => {
    const b = buildRestaurantBillDiscount(lines, 'amount', 17.7, true)
    expect(b.discount_mode).toBe('amount')
    expect(b.discount_value).toBe(15)
    expect(b.discount_amount).toBe(15)
    expect(b.payableTotal).toBe(159.3)
  })
  it('sin permiso no viaja descuento', () => {
    const b = buildRestaurantBillDiscount(lines, 'amount', 17.7, false)
    expect(b.discount_value).toBeUndefined()
    expect(b.payableTotal).toBe(177)
  })
  it('no descuenta más que el total', () => {
    expect(applyCheckoutDiscountToLines(lines, 'amount', 500).payableTotal).toBe(0)
  })
})
