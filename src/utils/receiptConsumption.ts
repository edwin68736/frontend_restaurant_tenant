import type { PrintData, PrintItem } from '@/types/printData'
import { roundDisplay } from '@/utils/money'

/** Texto por defecto de la línea única de una venta «por consumo». */
export const DEFAULT_CONSUMPTION_LABEL = 'CONSUMO'

/**
 * Líneas que se IMPRIMEN en ticket, A4, impresión directa y vista previa.
 *
 * Venta «por consumo»: el comprobante muestra UNA sola línea con el texto elegido y el total, en vez de cada plato. Es solo de
 * presentación: la venta, el stock, las comandas y el XML a SUNAT conservan el detalle completo (`data.items` no se modifica).
 * Sin `print_consumption_label` devuelve las líneas tal cual.
 */
export function receiptDisplayItems(data: Pick<PrintData, 'items' | 'print_consumption_label'>): PrintItem[] {
  const label = (data.print_consumption_label ?? '').trim()
  const items = data.items ?? []
  if (!label || items.length === 0) return items
  const sum = (pick: (it: PrintItem) => number) => roundDisplay(items.reduce((acc, it) => acc + (Number(pick(it)) || 0), 0))
  const total = sum((it) => it.total)
  const affectation = new Set(items.map((it) => it.igv_affectation_type ?? ''))
  return [
    {
      code: '',
      description: label,
      unit: 'NIU',
      quantity: 1,
      unit_price: total,
      discount: 0,
      subtotal: sum((it) => it.subtotal),
      tax_amount: sum((it) => it.tax_amount),
      total,
      igv_affectation_type: affectation.size === 1 ? [...affectation][0] || undefined : undefined,
    },
  ]
}

/** Valor para `print_consumption_label` al cobrar: undefined (detallado) o el texto elegido (por defecto «CONSUMO» si lo dejó vacío). */
export function consumptionLabelToSend(label: string | undefined): string | undefined {
  if (label === undefined) return undefined
  return label.trim() || DEFAULT_CONSUMPTION_LABEL
}
