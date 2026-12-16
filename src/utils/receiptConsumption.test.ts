import { describe, expect, it } from 'vitest'
import type { PrintItem } from '@/types/printData'
import { receiptDisplayItems } from './receiptConsumption'

const item = (description: string, quantity: number, total: number, extra: Partial<PrintItem> = {}): PrintItem => ({
  code: 'X',
  description,
  unit: 'NIU',
  quantity,
  unit_price: total / quantity,
  discount: 0,
  subtotal: total / 1.18,
  tax_amount: total - total / 1.18,
  total,
  igv_affectation_type: '10',
  ...extra,
})

describe('receiptDisplayItems (venta por consumo)', () => {
  const items = [item('Lomo saltado', 1, 25), item('Chicha', 3, 15)]

  it('sin etiqueta devuelve el detalle tal cual', () => {
    expect(receiptDisplayItems({ items })).toBe(items)
    expect(receiptDisplayItems({ items, print_consumption_label: '   ' })).toBe(items)
  })

  it('con etiqueta imprime una sola línea con el total y no toca el detalle', () => {
    const out = receiptDisplayItems({ items, print_consumption_label: ' CONSUMO ' })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ description: 'CONSUMO', quantity: 1, unit_price: 40, total: 40, igv_affectation_type: '10' })
    expect(items).toHaveLength(2)
  })

  it('suma importes y deja la afectación vacía si se mezclan', () => {
    const mixed = [item('Plato', 1, 10), item('Agua', 1, 5, { igv_affectation_type: '20' })]
    const [row] = receiptDisplayItems({ items: mixed, print_consumption_label: 'CONSUMO' })
    expect(row.total).toBe(15)
    expect(row.igv_affectation_type).toBeUndefined()
  })

  it('una operación gratuita (importe 0) no suma al total impreso', () => {
    const [row] = receiptDisplayItems({ items: [item('Plato', 1, 30), item('Cortesía', 1, 0)], print_consumption_label: 'CONSUMO' })
    expect(row.total).toBe(30)
  })
})
