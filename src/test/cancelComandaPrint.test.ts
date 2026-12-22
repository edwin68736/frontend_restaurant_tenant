/**
 * Impresión del ticket «ANULADO»: apagada por defecto, solo imprime ítems que cocina recibió, un ticket por
 * área en la impresora del área, y nunca lanza (la anulación ya se hizo en el servidor).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const sent = vi.hoisted(() => [] as string[])

vi.mock('@/lib/platform/detect', () => ({
  isTauriDesktop: () => true,
  isCapacitorAndroid: () => false,
  isNativeApp: () => true,
}))
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (_cmd: string, args: { input: { data_base64: string; printer_name?: string } }) => {
    sent.push(`${args.input.printer_name ?? ''}|${atob(args.input.data_base64)}`)
    return 'OK'
  },
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn(), message: vi.fn() } }))

import { printKitchenCancellation } from '@/utils/kitchenPrint'
import { PRINTER_SETTINGS_STORAGE_KEY, emptyPrinterSettings } from '@/services/printers.service'
import { writeTenantScoped } from '@/lib/tenantStorage'
import type { Comanda } from '@/services/restaurant.service'

function save(printOnCancel: boolean) {
  const s = emptyPrinterSettings()
  s.comandasDefault = { ...s.comandasDefault, connection: 'windows', printerName: 'COCINA-PR', printOnCancel }
  s.comandasByArea = {
    bar: { ...s.comandasDefault, printerName: 'BAR-PR' },
  }
  writeTenantScoped(PRINTER_SETTINGS_STORAGE_KEY, JSON.stringify(s))
}

const mk = (id: number, name: string, area: string, printed: boolean): Comanda =>
  ({ id, order_id: 1, session_id: 1, product_name: name, quantity: 2, unit_price: 1, status: 'pendiente', preparation_area: area, printed }) as unknown as Comanda

const labels = { tableName: 'Mesa 5', waiterName: 'Ana' }

describe('printKitchenCancellation', () => {
  beforeEach(() => {
    sent.length = 0
    localStorage.clear()
  })

  it('por defecto (interruptor apagado) no imprime nada', async () => {
    save(false)
    const ok = await printKitchenCancellation({ items: [{ comanda: mk(1, 'Lomo', 'cocina', true), orderNumber: 7 }], labels, reason: 'x' })
    expect(ok).toBe(false)
    expect(sent).toHaveLength(0)
  })

  it('no imprime ítems que nunca se imprimieron en la comanda', async () => {
    save(true)
    const ok = await printKitchenCancellation({ items: [{ comanda: mk(1, 'Lomo', 'cocina', false), orderNumber: 7 }], labels, reason: 'x' })
    expect(ok).toBe(false)
    expect(sent).toHaveLength(0)
  })

  it('un ticket por área, en la impresora del área, con ANULADO, motivo y quién anuló', async () => {
    save(true)
    const ok = await printKitchenCancellation({
      items: [
        { comanda: mk(1, 'Lomo', 'cocina', true), orderNumber: 7 },
        { comanda: mk(2, 'Pisco', 'bar', true), orderNumber: 7 },
      ],
      labels,
      reason: 'Cliente se arrepintió',
      cancelledBy: 'Luis',
    })
    expect(ok).toBe(true)
    expect(sent).toHaveLength(2)
    const bar = sent.find((s) => s.startsWith('BAR-PR|'))!
    const cocina = sent.find((s) => s.startsWith('COCINA-PR|'))!
    expect(bar).toContain('Pisco')
    expect(bar).not.toContain('Lomo')
    expect(cocina).toContain('Lomo')
    for (const t of [bar, cocina]) {
      expect(t).toContain('ANULADO')
      expect(t).toContain('PEDIDO: #7')
      expect(t).toContain('Motivo: Cliente se arrepintio')
      expect(t).toContain('Anulo: Luis')
    }
  })
})
