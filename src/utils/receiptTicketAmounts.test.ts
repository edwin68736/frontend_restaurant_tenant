import { describe, expect, it } from 'vitest'
import type { PrintData } from '@/types/printData'
import { buildSaleDocumentEscPos } from '@/services/printers.service'

function make(rows: [quantity: number, price: number][]): PrintData {
  const items = rows.map(([quantity, price]) => ({
    quantity,
    unit_price: price,
    total: quantity * price,
    description: 'Plato de prueba',
    unit: 'NIU',
  }))
  const total = items.reduce((s, i) => s + i.total, 0)
  return {
    doc_type: 'BOLETA',
    sunat_code: '03',
    series: 'B001',
    number: 'B001-1',
    issue_date: '29/12/2026',
    currency: 'PEN',
    company: { ruc: '20000000001', business_name: 'EMPRESA DE PRUEBA' },
    client: { doc_type: '0', doc_number: '99999999', business_name: 'Clientes Varios' },
    items,
    subtotal: total / 1.18,
    tax_amount: total - total / 1.18,
    total,
    payments: [],
    qr_data: '',
    branch: {},
  } as unknown as PrintData
}

const escLines = async (data: PrintData, paperWidthMm: 58 | 80) =>
  new TextDecoder('latin1')
    .decode(await buildSaleDocumentEscPos(data, paperWidthMm))
    .replace(/[^\x20-\x7e\n]/g, '')
    .split('\n')

describe.each([58, 80] as const)('importes con miles en el ticket térmico de %i mm', (paper) => {
  it('ninguna fila recorta el importe', async () => {
    const lines = await escLines(
      make([
        [1, 1250],
        [10, 1250],
        [1250, 9876.5],
      ]),
      paper,
    )
    for (const t of ['1,250.00', '12,500.00', '12,345,625.00']) {
      expect(lines.some((l) => l.endsWith(`S/${t}`))).toBe(true)
    }
    expect(lines.some((l) => l.startsWith('1,250 '))).toBe(true)
  })
})

it('con importes menores a mil la fila sigue junto a la descripción', async () => {
  const lines = await escLines(make([[2, 25]]), 80)
  expect(lines.some((l) => /^2\s+Plato de prueba\s+S\/25\.00\s+S\/50\.00$/.test(l))).toBe(true)
})
