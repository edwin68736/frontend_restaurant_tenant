export interface PrintData {
  doc_type: string
  sunat_code: string
  series: string
  number: string
  issue_date: string
  issue_time?: string
  currency: string
  sunat_hash?: string
  qr_data: string
  legend_text?: string
  client: PrintClient | null
  company: PrintCompany
  branch: PrintBranch
  items: PrintItem[]
  subtotal: number
  tax_amount: number
  /** Incluye el recargo al consumo (si lo hay); `subtotal` e IGV no. */
  total: number
  /** Recargo al consumo (DL 25988, sin IGV). Omitido por el servidor si es 0. */
  service_charge_amount?: number
  service_charge_rate?: number
  totals_by_affectation?: Record<string, PrintAffectTotal>
  payments: PrintPayment[]
  /** Nota crédito/débito (07/08): documento afectado (SUNAT). */
  affected_doc_sunat_code?: string
  affected_doc_number?: string
  credit_note_reason?: string
  /** Tipo de nota: código del catálogo 09/10 y su etiqueta «01 - Anulación de la operación». */
  note_type_code?: string
  note_type_label?: string
  /** Vuelto cuando la suma de pagos supera el total (p. ej. efectivo). */
  change_amount?: number
  seller_name?: string
  fiscal?: { fiscal_observations?: string }
  /** Venta «por consumo»: con texto, el comprobante imprime UNA línea con este texto y el total (items sigue con el detalle). */
  print_consumption_label?: string
  payment_condition?: string
  bank_accounts?: PrintBankAccount[]
  payment_wallet?: PrintPaymentWallet
}

export interface PrintPaymentWallet {
  provider: string
  phone: string
  qr_url: string
  show_on_a4: boolean
  show_on_ticket: boolean
}

export interface PrintClient {
  doc_type: string
  doc_number: string
  business_name: string
  address?: string
}

export interface PrintCompany {
  ruc: string
  business_name: string
  trade_name?: string
  address?: string
  phone?: string
  email?: string
  website?: string
  logo_url?: string
  /** Información adicional (config empresa); solo ticket si tiene texto. */
  additional_notes?: string
  /**
   * Discriminar IGV/valor de venta en el impreso. Default true. Nuevo RUS = false
   * (la boleta muestra solo el total; el XML sí lleva el IGV).
   */
  show_igv_breakdown?: boolean
  /** Solo nota de venta (SUNAT 00): false = no mostrar la razón social (se imprime el nombre comercial). Default true. */
  show_business_name_on_sale_note?: boolean
  /** Solo nota de venta (SUNAT 00): false = solo total a pagar, sin Op. gravadas / IGV. Default true. */
  show_igv_breakdown_on_sale_note?: boolean
}

export interface PrintBranch {
  name: string
  address?: string
}

export interface PrintBankAccount {
  name?: string
  bank_name: string
  account_number: string
  currency: string
}

export interface PrintItem {
  code: string
  description: string
  unit: string
  quantity: number
  unit_price: number
  discount: number
  subtotal: number
  tax_amount: number
  total: number
  igv_affectation_type?: string
  modifiers_json?: string
  /** Nota de la línea (el backend la envía en print_data.items[].item_note). */
  item_note?: string
}

export interface PrintAffectTotal {
  code: string
  description: string
  subtotal: number
  tax_amount: number
  total: number
}

export interface PrintPayment {
  method: string
  amount: number
  reference?: string
}
