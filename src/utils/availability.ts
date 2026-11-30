/**
 * Regla «no se pide ni se vende lo que no hay», sin React ni red. El servidor calcula la disponibilidad (ya descuenta lo comandado sin
 * cobrar); aquí solo se resta lo que está en el carrito sin enviar. Sin dato de un producto no se bloquea nada: el servidor valida igual.
 */
import type { Product } from '@/services/products.service'
import type { Portions } from '@/utils/recipeStock'
import { appendCatalogLine, type CatalogCartLine, type PosCartLine } from '@/utils/posCart'
import { formatAmountDisplay } from '@/utils/money'

export type AvailabilitySource = 'stock' | 'recipe' | 'combo' | ''

export type PresentationAvailability = {
  presentation_id: number
  limited: boolean
  sellable: boolean
  available: number | null
  committed: number
  held_by?: string[]
}

export type ProductAvailability = {
  product_id: number
  limited: boolean
  sellable: boolean
  /** Porciones si source = recipe. */
  available: number | null
  committed: number
  held_by?: string[]
  source: AvailabilitySource
  limiting?: string
  presentations?: PresentationAvailability[]
}

export type AvailabilityMap = Record<number, ProductAvailability>

export type StockShortage = {
  message: string
  product_id: number
  presentation_id?: number
  kind: string
  available: number
  required: number
  lines: number[]
  held_by?: string[]
}

export type StockCheck = { ok: boolean; shortages: StockShortage[] }

const EPSILON = 0.0005
const round3 = (n: number) => Math.round(n * 1000) / 1000

type Demand = { productId: number; presentationId: number; quantity: number; name: string }

function linePresentationId(line: CatalogCartLine): number {
  return Number(line.modifiers.find((m) => m.type === 'variant')?.option_id) || 0
}

/** Lo que consume una línea: el producto (o su presentación) y, en un combo, sus componentes. */
export function lineDemands(line: PosCartLine, quantity: number = line.quantity): Demand[] {
  if (line.kind !== 'catalog') return []
  if (line.combo) {
    return line.combo.components.map((c) => ({
      productId: c.product_id,
      presentationId: 0,
      quantity: (Number(c.quantity) || 0) * quantity,
      name: c.product_name || line.product.name,
    }))
  }
  return [{ productId: line.product.id, presentationId: linePresentationId(line), quantity, name: line.product.name }]
}

export function cartProductIds(cart: PosCartLine[]): number[] {
  const ids = new Set<number>()
  for (const line of cart) {
    if (line.kind !== 'catalog') continue
    ids.add(line.product.id)
    for (const d of lineDemands(line)) ids.add(d.productId)
  }
  return [...ids]
}

/** Cantidad de un producto (o de una presentación) que ya está en el carrito, contando la que va dentro de combos. */
export function cartUsage(cart: PosCartLine[], productId: number, presentationId?: number, exceptIndex?: number): number {
  let total = 0
  cart.forEach((line, i) => {
    if (i === exceptIndex) return
    for (const d of lineDemands(line)) {
      if (d.productId !== productId) continue
      if (presentationId !== undefined && d.presentationId !== presentationId) continue
      total += d.quantity
    }
  })
  return round3(total)
}

/** Tope del servidor para un producto o presentación; null = sin tope o no se sabe. */
function stockLimit(map: AvailabilityMap, productId: number, presentationId: number): { limit: number; recipe: boolean } | null {
  const entry = map[productId]
  if (!entry) return null
  const recipe = entry.source === 'recipe'
  if (entry.presentations?.length) {
    const p = entry.presentations.find((x) => x.presentation_id === presentationId)
    if (!p) return entry.sellable ? null : { limit: 0, recipe }
    if (!p.sellable) return { limit: 0, recipe }
    return p.limited && p.available != null ? { limit: p.available, recipe } : null
  }
  if (!entry.sellable) return { limit: 0, recipe }
  return entry.limited && entry.available != null ? { limit: entry.available, recipe } : null
}

export type LineLimit = { max: number | null; name: string }

/**
 * Cuántas unidades de `line` caben contando las demás líneas del carrito (`exceptIndex` = la propia, si ya está).
 * `name` es el producto que limita.
 */
export function maxLineQuantity(map: AvailabilityMap, cart: PosCartLine[], line: PosCartLine, exceptIndex?: number): LineLimit {
  let result: LineLimit = { max: null, name: line.kind === 'catalog' ? line.product.name : '' }
  if (line.kind !== 'catalog') return result
  if (map[line.product.id]?.sellable === false) return { max: 0, name: line.product.name }

  // Dos grupos de un combo pueden elegir el mismo producto: su consumo por unidad se suma.
  const perUnit = new Map<string, Demand>()
  for (const d of lineDemands(line, 1)) {
    const key = `${d.productId}:${d.presentationId}`
    const prev = perUnit.get(key)
    perUnit.set(key, prev ? { ...prev, quantity: prev.quantity + d.quantity } : d)
  }
  for (const d of perUnit.values()) {
    if (d.quantity <= 0) continue
    // Componente con presentaciones: no se sabe de cuál sale; lo revisa el servidor.
    if (line.combo && map[d.productId]?.presentations?.length) continue
    const stock = stockLimit(map, d.productId, d.presentationId)
    if (!stock) continue
    const used = cartUsage(cart, d.productId, d.presentationId, exceptIndex)
    let max = Math.max(0, round3((stock.limit - used) / d.quantity))
    if (stock.recipe || line.combo) max = Math.floor(max + 1e-9)
    if (result.max === null || max < result.max) result = { max, name: d.name }
  }
  return result
}

export type AddResult = {
  cart: PosCartLine[]
  /** soldout: el servidor lo da por agotado. exhausted: lo que queda ya está en el carrito. */
  status: 'added' | 'capped' | 'soldout' | 'exhausted'
  merged: boolean
  name: string
}

/** appendCatalogLine con el tope de disponibilidad. */
export function addCartLine(cart: PosCartLine[], line: CatalogCartLine, map: AvailabilityMap): AddResult {
  const rejected = { cart, merged: false }
  if (map[line.product.id]?.sellable === false) return { ...rejected, status: 'soldout', name: line.product.name }
  const { max, name } = maxLineQuantity(map, cart, line)
  if (max !== null && max <= EPSILON) {
    const inCart = lineDemands(line).some((d) => cartUsage(cart, d.productId, d.presentationId) > 0)
    return { ...rejected, status: inCart ? 'exhausted' : 'soldout', name }
  }
  const quantity = max === null ? line.quantity : Math.min(line.quantity, max)
  const result = appendCatalogLine(cart, { ...line, quantity })
  const capped = quantity < line.quantity || !!result.capped
  return { cart: result.cart, merged: result.merged, status: capped ? 'capped' : 'added', name }
}

/** Cantidad permitida al pulsar +/- o escribirla. Bajar siempre se puede. */
export function limitCartQuantity(
  cart: PosCartLine[],
  index: number,
  requested: number,
  map: AvailabilityMap,
): { quantity: number; capped: boolean; name: string; legacyLimit?: number } {
  const line = cart[index]
  const name = line?.kind === 'catalog' ? line.product.name : ''
  if (!line || line.kind !== 'catalog' || requested <= line.quantity) return { quantity: requested, capped: false, name }
  let limit = maxLineQuantity(map, cart, line, index)
  // Sin disponibilidad (servidor antiguo o sin red) queda el tope que se guardó al elegir la presentación.
  let legacyLimit: number | undefined
  if (!map[line.product.id] && line.stock_limit !== undefined) {
    legacyLimit = line.stock_limit
    limit = { max: line.stock_limit, name }
  }
  if (limit.max === null || requested <= limit.max) return { quantity: requested, capped: false, name }
  return { quantity: Math.max(line.quantity, limit.max), capped: true, name: limit.name, legacyLimit }
}

export function heldByText(heldBy?: string[]): string | undefined {
  return heldBy?.length ? `Pedido en ${heldBy.join(', ')}` : undefined
}

export type ChoiceState = {
  soldOut: boolean
  /** Lo que queda descontando el carrito; null = sin tope o no se sabe. */
  remaining: number | null
  recipe: boolean
  heldBy?: string
}

/** Estado de una presentación en el modal; null = sin dato del servidor. */
export function presentationState(
  map: AvailabilityMap,
  cart: PosCartLine[],
  productId: number,
  presentationId: number,
): ChoiceState | null {
  const entry = map[productId]
  const p = entry?.presentations?.find((x) => x.presentation_id === presentationId)
  if (!entry || !p) return null
  const recipe = entry.source === 'recipe'
  let remaining: number | null = null
  if (p.limited && p.available != null) {
    remaining = Math.max(0, round3(p.available - cartUsage(cart, productId, presentationId)))
  }
  const soldOut = !p.sellable || (remaining !== null && (recipe ? remaining < 1 : remaining <= EPSILON))
  return { soldOut, remaining, recipe, heldBy: heldByText(p.held_by) }
}

/** Estado de una opción de combo que consume `quantity` unidades por combo. */
export function comboOptionState(map: AvailabilityMap, cart: PosCartLine[], productId: number, quantity: number): ChoiceState {
  const entry = map[productId]
  const free: ChoiceState = { soldOut: false, remaining: null, recipe: false }
  if (!entry) return free
  const recipe = entry.source === 'recipe'
  if (!entry.sellable) return { soldOut: true, remaining: 0, recipe, heldBy: heldByText(entry.held_by) }
  if (entry.presentations?.length || !entry.limited || entry.available == null) return free
  const remaining = Math.max(0, round3(entry.available - cartUsage(cart, productId)))
  return { soldOut: remaining + EPSILON < quantity, remaining, recipe, heldBy: heldByText(entry.held_by) }
}

export type CardStock = {
  soldOut: boolean
  /** Línea bajo el nombre: «Agotado», «Stock: n», «Porciones: n» o nada. */
  label: string | null
  alert: boolean
  /** Quién tiene comandado lo que falta. */
  heldBy?: string
}

const stockText = (n: number) => formatAmountDisplay(n)

/** Lo que muestra la tarjeta de la carta. `canSeeStock` = el usuario ya podía ver las cifras de stock. */
export function cardStock(args: {
  product: Pick<Product, 'id' | 'manage_stock'>
  entry?: ProductAvailability
  cart: PosCartLine[]
  stockQuantity?: number
  recipePortions?: Portions
  canSeeStock: boolean
}): CardStock {
  const { product, entry, cart, stockQuantity, recipePortions, canSeeStock } = args
  if (entry && !entry.sellable) {
    const holders = [...(entry.held_by ?? []), ...(entry.presentations ?? []).flatMap((p) => p.held_by ?? [])]
    return { soldOut: true, label: 'Agotado', alert: true, heldBy: heldByText([...new Set(holders)]) }
  }
  if (entry?.limited && entry.available != null) {
    const left = Math.max(0, round3(entry.available - cartUsage(cart, product.id)))
    if (entry.source === 'recipe') return { soldOut: false, label: `Porciones: ${Math.floor(left)}`, alert: left < 1 }
    return { soldOut: false, label: `Stock: ${canSeeStock ? stockText(left) : '—'}`, alert: false }
  }
  // Sin tope o sin dato: como siempre.
  if (recipePortions !== undefined) {
    return {
      soldOut: false,
      label: recipePortions === null ? null : `Porciones: ${recipePortions}`,
      alert: recipePortions === 0,
    }
  }
  const label = product.manage_stock ? `Stock: ${stockQuantity !== undefined ? stockText(stockQuantity) : '—'}` : null
  return { soldOut: false, label, alert: false }
}

/** Mensajes de uno o varios chequeos, sin repetir el mismo faltante. */
export function shortageMessages(checks: (StockCheck | null | undefined)[]): string[] {
  const seen = new Map<string, string>()
  for (const check of checks) {
    if (!check || check.ok) continue
    for (const s of check.shortages ?? []) {
      const key = `${s.kind}:${s.product_id}:${s.presentation_id ?? 0}`
      if (!seen.has(key)) seen.set(key, s.message)
    }
  }
  return [...seen.values()]
}
