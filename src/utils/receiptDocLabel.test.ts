import { jsPDF } from 'jspdf'
import { describe, expect, it } from 'vitest'
import type { PrintData } from '@/types/printData'
import { generateReceiptPdf } from '@/utils/receiptPdf'

const receipt = (docType: string) =>
  ({
    doc_type: 'BOLETA',
    sunat_code: '03',
    series: 'B001',
    number: 'B001-953',
    issue_date: '2026-12-29',
    currency: 'PEN',
    company: { ruc: '20000000001', business_name: 'EMPRESA DE PRUEBA' },
    client: { doc_type: docType, doc_number: '1234568', business_name: 'Optimus Prime' },
    items: [{ quantity: 1, unit_price: 180, total: 180, description: 'Paneton', unit: 'NIU' }],
    subtotal: 162.9,
    tax_amount: 17.1,
    total: 180,
    payments: [],
    qr_data: '',
    branch: {},
  }) as unknown as PrintData

/** Genera el PDF real y devuelve cada texto escrito. */
async function writtenTexts(data: PrintData, format: 'ticket' | 'a4') {
  const out: string[] = []
  const api = jsPDF.API as unknown as { events: unknown[] }
  const hook = [
    'initialized',
    function (this: jsPDF) {
      const original = this.text.bind(this)
      this.text = ((text: string | string[], x: number, y: number, ...rest: never[]) => {
        if (typeof text === 'string') out.push(text.trim())
        return original(text, x, y, ...rest)
      }) as jsPDF['text']
    },
  ]
  api.events.push(hook)
  try {
    await generateReceiptPdf(data, format)
  } finally {
    api.events.splice(api.events.indexOf(hook), 1)
  }
  return out
}

describe('etiqueta del documento del cliente', () => {
  const cases = [
    ['4', 'C.E.:', 'C.E.:'],
    ['11', 'C.E.:', 'C.E.:'],
    ['7', 'Pasaporte:', 'Pasaporte:'],
    ['6', 'RUC:', 'RUC:'],
    ['1', 'DNI:', 'DNI:'],
    ['0', 'Doc.:', 'Doc.trib.no.dom.sin.ruc:'],
    ['A', 'Doc.:', 'Documento:'],
  ]
  for (const [docType, ticket, a4] of cases) {
    it(`tipo ${docType}: ticket "${ticket}", A4 "${a4}"`, async () => {
      expect(await writtenTexts(receipt(docType), 'ticket')).toContain(ticket)
      expect(await writtenTexts(receipt(docType), 'a4')).toContain(a4)
    })
  }
})
