import type { Sale } from '@/services/sales.service'
import { formatSaleDocumentNumber } from '@/services/sales.service'
import { billingStatusDisplayLabel } from '@/constants/billingStatus'
import { formatDisplayDate } from '@/utils/datesPeru'
import { exportTableToExcel, type ExportColumn as ExcelExportColumn } from '@/utils/exportExcel'
import { exportTableToPdf, type ExportColumn as PdfExportColumn } from '@/utils/exportPdf'
import { formatNumber } from '@/utils/formatNumber'

export type SalesExportRow = {
  fecha: string
  comprobante: string
  cliente: string
  total: number
  estado?: string
  estadoSunat?: string
  convertido: string
  notaOrigen: string
}

function toExportRows(sales: Sale[], opts?: { includeBilling?: boolean }): SalesExportRow[] {
  return sales.map((s) => ({
    fecha: formatDisplayDate(s.issue_date),
    comprobante: `${s.doc_type} ${formatSaleDocumentNumber(s)}`.trim(),
    cliente: s.contact_name ?? '—',
    total: Number(s.total) || 0,
    estado: s.status === 'cancelled' ? 'Anulada' : 'Activa',
    estadoSunat: opts?.includeBilling ? billingStatusDisplayLabel(s.billing_status) : undefined,
    convertido: s.is_converted ? 'Sí' : 'No',
    notaOrigen: s.converted_from_number ?? '',
  }))
}

/** Total vigente de lo convertido desde una nota de venta (ya contado al vender la nota): mismo criterio que salesActiveTotal. */
export function salesConvertedTotal(sales: Sale[]): number {
  return salesActiveTotal(sales.filter((s) => s.is_converted))
}

/** Total vigente: sin anuladas ni notas de crédito/débito (mismo criterio que las tarjetas del reporte). */
export function salesActiveTotal(sales: Sale[]): number {
  return sales.reduce(
    (acc, s) =>
      s.status === 'cancelled' || s.doc_type === 'NOTA_CREDITO' || s.doc_type === 'NOTA_DEBITO'
        ? acc
        : acc + (Number(s.total) || 0),
    0,
  )
}

function excelColumns(includeBilling: boolean): ExcelExportColumn<SalesExportRow>[] {
  const base: ExcelExportColumn<SalesExportRow>[] = [
    { key: 'fecha', label: 'Fecha' },
    { key: 'comprobante', label: 'Comprobante' },
    { key: 'cliente', label: 'Cliente' },
    {
      key: 'total',
      label: 'Total (S/)',
      excelNumber: true,
      format: (v: unknown) => formatNumber(v),
    },
    { key: 'estado', label: 'Estado' },
  ]
  if (includeBilling) base.push({ key: 'estadoSunat', label: 'Estado SUNAT' })
  base.push({ key: 'convertido', label: 'Convertido' }, { key: 'notaOrigen', label: 'Nota de venta origen' })
  return base
}

function pdfColumns(includeBilling: boolean): PdfExportColumn<SalesExportRow>[] {
  const base = excelColumns(includeBilling)
  return base.map((c, i) => ({
    ...c,
    width: [28, 45, 50, 25, 22, 28, 22, 40][i] ?? 30,
  }))
}

export async function exportSalesListExcel(
  title: string,
  sales: Sale[],
  filename: string,
  opts?: { includeBilling?: boolean },
): Promise<void> {
  await exportTableToExcel(
    title,
    excelColumns(!!opts?.includeBilling),
    toExportRows(sales, opts),
    filename,
    { total: salesActiveTotal(sales) },
    [{ label: 'De los cuales convertidos desde nota de venta', values: { total: salesConvertedTotal(sales) } }],
  )
}

export function exportSalesListPdf(
  title: string,
  sales: Sale[],
  filename: string,
  opts?: { includeBilling?: boolean },
): void {
  exportTableToPdf(title, pdfColumns(!!opts?.includeBilling), toExportRows(sales, opts), filename)
}
