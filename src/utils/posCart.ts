import type { Product } from '@/services/products.service'
import { calcItem } from '@/utils/taxCalc'
import type { TaxConfig } from '@/utils/taxCalc'
import { isBonificacionGravada } from '@/constants/igvAffectation'
import type { CartModifierEntry } from '@/types/productModifiers'
import {
  buildConfigureKey,
  calcUnitPriceWithModifiers,
  modifiersToJson,
} from '@/utils/productModifiers'
import { roundMoney } from '@/utils/checkoutDiscount'
import {
  calcComboUnitPrice,
  comboSelectionsToJson,
  comboSignature,
  type ComboCartState,
} from '@/utils/comboCart'

export type CatalogCartLine = {
  kind: 'catalog'
  /** Identificador estable para React (no cambia al editar notas/precio). */
  lineId: string
  product: Product
  quantity: number
  /** Nota libre de cocina (sin cebolla, etc.). */
  notes?: string
  base_price: number
  unit_price: number
  modifiers: CartModifierEntry[]
  configureKey: string
  /**
   * Solo si product.has_combo: lo que el cliente eligió en cada grupo.
   * Un combo es un producto de catálogo con una selección encima, así que reusa esta línea
   * (impuestos, fusión y precio acordado funcionan igual) en vez de ser un tipo aparte.
   */
  combo?: ComboCartState
  /**
   * Stock disponible de la presentación elegida al agregar (productos con control de stock y
   * presentaciones): tope de cantidad en el carrito. El backend valida igual al pedir y al cobrar.
   */
  stock_limit?: number
}

export type ManualCartLine = {
  kind: 'manual'
  lineId: string
  description: string
  code: string
  unit: string
  unit_price: number
  quantity: number
  notes?: string
  igv_affectation_type: string
  price_includes_igv: boolean
}

export type PosCartLine = CatalogCartLine | ManualCartLine

export function isManualCartLine(line: PosCartLine): line is ManualCartLine {
  return line.kind === 'manual'
}

export function isCatalogCartLine(line: PosCartLine): line is CatalogCartLine {
  return line.kind === 'catalog'
}

export function cartLineKey(line: PosCartLine, _index?: number): string {
  if (line.kind === 'manual') return line.lineId
  return line.lineId
}

function newCartLineId(prefix = 'cart'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function cartLineLabel(line: PosCartLine): string {
  return line.kind === 'catalog' ? line.product.name : line.description.trim() || 'Producto manual'
}

export function cartLineUnitPrice(line: PosCartLine): number {
  if (line.kind === 'catalog') return Number(line.unit_price) || 0
  return Number(line.unit_price) || 0
}

export function cartLineBasePrice(line: PosCartLine): number {
  if (line.kind === 'catalog') return Number(line.base_price) || Number(line.product.sale_price) || 0
  return Number(line.unit_price) || 0
}

/**
 * ¿Se puede editar el precio unitario de la línea? Manual: siempre. Del catálogo: solo con el permiso de precio, o si
 * el producto no tiene precio configurado (sin eso no se podría vender).
 */
export function canEditCartLinePrice(line: PosCartLine, allowSalePriceEdit: boolean): boolean {
  if (line.kind === 'manual') return true
  return allowSalePriceEdit || !(cartLineBasePrice(line) > 0)
}

/**
 * true si la línea no tiene un precio de venta real. No hay excepción por bonificación: en
 * afectación '15' lo que se cobra al cliente se fuerza a 0 en el checkout (ver
 * cartLineTaxTotals/isBonificacionGravada más abajo), pero el precio unitario/de referencia
 * siempre debe ser mayor a 0 — así que este chequeo aplica igual a todas las líneas.
 */
export function cartLineHasMissingPrice(line: PosCartLine): boolean {
  return !(cartLineUnitPrice(line) > 0)
}

export function cartLineTotal(
  line: PosCartLine,
  taxRate: number,
  taxConfig: Partial<TaxConfig> | undefined,
): number {
  return cartLineTaxTotals(line, taxRate, taxConfig).total
}

export function cartLineTaxTotals(
  line: PosCartLine,
  taxRate: number,
  taxConfig: Partial<TaxConfig> | undefined,
): { subtotal: number; taxAmount: number; total: number } {
  const unit = cartLineUnitPrice(line)
  const aff =
    line.kind === 'catalog' ? (line.product.igv_affectation_type ?? '10') : line.igv_affectation_type
  const t =
    line.kind === 'catalog'
      ? calcItem(
          unit,
          line.quantity,
          0,
          line.product.igv_affectation_type ?? '10',
          line.product.price_includes_igv ?? true,
          taxRate,
          taxConfig,
        )
      : calcItem(
          line.unit_price,
          line.quantity,
          0,
          line.igv_affectation_type,
          line.price_includes_igv,
          taxRate,
          taxConfig,
        )
  // Bonificación gravada ('15'): es gratuita → no cobra nada en el checkout (base, IGV y total en 0).
  // El valor fiscal referencial lo calcula el backend al emitir el comprobante.
  return isBonificacionGravada(aff) ? { subtotal: 0, taxAmount: 0, total: 0 } : t
}

/** Clave de fusión en carrito: modificadores, elección del combo, nota y precio acordado. */
export function buildCatalogConfigureKey(
  modifiers: CartModifierEntry[],
  notes: string,
  unitPrice: number,
  combo?: ComboCartState,
): string {
  const base = `${buildConfigureKey(modifiers, notes)}@u${roundMoney(unitPrice).toFixed(2)}`
  if (!combo) return base
  return `${base}@c${comboSignature(combo.components)}`
}

export function applyCatalogLineUnitPrice(line: CatalogCartLine, unitPrice: number): CatalogCartLine {
  const price = roundMoney(Math.max(0, unitPrice))
  return {
    ...line,
    unit_price: price,
    configureKey: buildCatalogConfigureKey(line.modifiers, line.notes ?? '', price, line.combo),
  }
}

export function createCatalogCartLine(
  product: Product,
  partial?: {
    lineId?: string
    quantity?: number
    notes?: string
    modifiers?: CartModifierEntry[]
    base_price?: number
    combo?: ComboCartState
    stock_limit?: number
  },
): CatalogCartLine {
  const base = partial?.base_price ?? (Number(product.sale_price) || 0)
  const modifiers = partial?.modifiers ?? []
  const notes = partial?.notes ?? ''
  const combo = partial?.combo
  // El combo cobra su precio fijo + sobreprecios; el resto, base + extras.
  const unit_price = combo
    ? calcComboUnitPrice(base, combo.components)
    : calcUnitPriceWithModifiers(base, modifiers)
  return {
    kind: 'catalog',
    lineId: partial?.lineId ?? newCartLineId(),
    product,
    quantity: partial?.quantity ?? 1,
    notes,
    base_price: base,
    unit_price,
    modifiers,
    configureKey: buildCatalogConfigureKey(modifiers, notes, unit_price, combo),
    ...(combo ? { combo } : {}),
    ...(partial?.stock_limit !== undefined ? { stock_limit: partial.stock_limit } : {}),
  }
}

export function createManualCartLine(partial?: Partial<ManualCartLine>): ManualCartLine {
  return {
    kind: 'manual',
    lineId: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    description: partial?.description ?? '',
    code: partial?.code ?? 'MANUAL',
    unit: partial?.unit ?? 'NIU',
    unit_price: partial?.unit_price ?? 0,
    quantity: partial?.quantity ?? 1,
    notes: partial?.notes ?? '',
    igv_affectation_type: partial?.igv_affectation_type ?? '10',
    price_includes_igv: partial?.price_includes_igv ?? true,
  }
}

export function catalogLinesMatch(a: CatalogCartLine, b: CatalogCartLine): boolean {
  return a.product.id === b.product.id && a.configureKey === b.configureKey
}

export type AppendCatalogResult = { cart: PosCartLine[]; merged: boolean; capped?: boolean }

/** Cantidad permitida para una línea: respeta su tope de stock (si lo tiene). */
export function clampToStockLimit(line: CatalogCartLine, qty: number): { qty: number; capped: boolean } {
  if (line.stock_limit === undefined || qty <= line.stock_limit) return { qty, capped: false }
  return { qty: Math.max(0, line.stock_limit), capped: true }
}

/**
 * Agrega o incrementa cantidad si producto, modificadores, nota y precio coinciden.
 * Si la línea tiene tope de stock (presentación con stock controlado) no lo supera: `capped`
 * indica que se recortó para avisar al cajero.
 */
export function appendCatalogLine(cart: PosCartLine[], line: CatalogCartLine): AppendCatalogResult {
  const i = cart.findIndex((x) => x.kind === 'catalog' && catalogLinesMatch(x, line))
  if (i >= 0) {
    let capped = false
    return {
      cart: cart.map((x, j) => {
        if (j !== i || x.kind !== 'catalog') return x
        const r = clampToStockLimit(x, x.quantity + line.quantity)
        capped = r.capped
        return { ...x, quantity: r.qty }
      }),
      merged: true,
      capped,
    }
  }
  return { cart: [...cart, line], merged: false }
}

export function cartToOrderItems(cart: PosCartLine[]) {
  return cart.map((x) => {
    if (x.kind === 'manual') {
      const name = x.description.trim()
      if (!name) throw new Error('Completa la descripción del producto manual')
      return {
        product_code: (x.code || 'MANUAL').trim(),
        product_name: name,
        quantity: x.quantity,
        unit_price: x.unit_price,
        notes: (x.notes ?? '').trim(),
        modifiers_json: '',
        igv_affectation_type: x.igv_affectation_type || '10',
        price_includes_igv: x.price_includes_igv,
      }
    }
    return {
      product_id: x.product.id,
      product_code: x.product.code || '',
      product_name: x.product.name,
      quantity: x.quantity,
      unit_price: x.unit_price,
      notes: (x.notes ?? '').trim(),
      // El backend resuelve y valida la presentación elegida (si hay) a partir de este JSON —
      // ver resolveRestaurantOrderItem/calcRestaurantUnitPrice — y es quien decide de qué
      // variante descuenta stock, en vez de confiar en un presentation_id suelto del cliente.
      modifiers_json: modifiersToJson(x.modifiers),
      // El backend explota el combo en una comanda por área usando esta elección.
      ...(x.combo ? { combo_json: comboSelectionsToJson(x.combo.selections) } : {}),
    }
  })
}

export function sumCartQty(cart: PosCartLine[]): number {
  return cart.reduce((s, x) => s + x.quantity, 0)
}

/** Etiqueta corta para mostrar cómo se interpreta el precio unitario (manual / carrito). */
export function manualPriceIgvLabel(priceIncludesIgv: boolean, igvAffectationType: string): string {
  const aff = String(igvAffectationType || '10').trim()
  if (['20', '21', '30', '31', '32', '33', '34', '35', '36', '40'].includes(aff)) {
    return 'Sin IGV (afectación no gravada)'
  }
  return priceIncludesIgv ? 'Unit. incluye IGV' : 'Unit. + IGV en el total'
}

export function sumCartTotal(
  cart: PosCartLine[],
  taxRate: number,
  taxConfig: Partial<TaxConfig> | undefined,
): number {
  return cart.reduce((s, line) => s + cartLineTotal(line, taxRate, taxConfig), 0)
}
