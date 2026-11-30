import { skipSoldOutPicks } from '@/utils/comboCart'
import { describe, expect, it } from 'vitest'
import type { Product } from '@/services/products.service'
import {
  addCartLine,
  cardStock,
  cartProductIds,
  cartUsage,
  comboOptionState,
  limitCartQuantity,
  maxLineQuantity,
  presentationState,
  shortageMessages,
  type AvailabilityMap,
  type ProductAvailability,
} from '@/utils/availability'
import { createCatalogCartLine } from '@/utils/posCart'

const product = (id: number, over: Partial<Product> = {}) =>
  ({ id, code: `P${id}`, name: `Producto ${id}`, sale_price: 10, manage_stock: true, ...over }) as Product

const entry = (id: number, available: number | null, over: Partial<ProductAvailability> = {}): ProductAvailability => ({
  product_id: id,
  limited: available !== null,
  sellable: available === null || available > 0,
  available,
  committed: 0,
  source: 'stock',
  ...over,
})

const map = (...entries: ProductAvailability[]): AvailabilityMap => Object.fromEntries(entries.map((e) => [e.product_id, e]))

const line = (id: number, quantity = 1, notes = '') => createCatalogCartLine(product(id), { quantity, notes })

const presentationLine = (id: number, presentationId: number, quantity = 1) =>
  createCatalogCartLine(product(id), {
    quantity,
    modifiers: [{ group_id: 0, group_name: 'Presentación', type: 'variant', option_id: presentationId, option_name: 'P', extra_price: 5 }],
  })

const comboLine = (id: number, components: [number, number][], quantity = 1) =>
  createCatalogCartLine(product(id, { has_combo: true }), {
    quantity,
    combo: {
      selections: [],
      components: components.map(([productId, qty], i) => ({
        group_id: i + 1,
        group_name: 'G',
        selection_type: 'single' as const,
        product_id: productId,
        product_name: `Producto ${productId}`,
        quantity: qty,
        extra_price: 0,
      })),
    },
  })

describe('tope al agregar', () => {
  it('sin dato o sin tope no bloquea', () => {
    expect(addCartLine([], line(1, 50), {}).status).toBe('added')
    expect(addCartLine([], line(1, 50), map(entry(1, null))).status).toBe('added')
  })

  it('agotado según el servidor: no se agrega', () => {
    const r = addCartLine([], line(1), map(entry(1, 0)))
    expect(r.status).toBe('soldout')
    expect(r.cart).toEqual([])
  })

  it('cuenta todas las líneas del mismo producto, aunque tengan notas distintas', () => {
    const cart = [line(1, 1, 'sin ají'), line(1, 1)]
    expect(addCartLine(cart, line(1, 1, 'otra'), map(entry(1, 2))).status).toBe('exhausted')
    expect(addCartLine(cart, line(1, 1), map(entry(1, 3))).status).toBe('added')
  })

  it('al fusionar recorta a lo que queda', () => {
    const r = addCartLine([line(1, 2)], line(1, 5), map(entry(1, 4)))
    expect(r).toMatchObject({ status: 'capped', merged: true })
    expect(r.cart[0].quantity).toBe(4)
  })

  it('venta por peso: admite el resto fraccionario', () => {
    const r = addCartLine([], line(1, 1), map(entry(1, 0.5)))
    expect(r.status).toBe('capped')
    expect(r.cart[0].quantity).toBe(0.5)
  })

  it('porciones de receta: solo enteras', () => {
    expect(maxLineQuantity(map(entry(1, 2.7, { source: 'recipe' })), [], line(1)).max).toBe(2)
  })

  it('cada presentación tiene su propio saldo', () => {
    const stock = map(
      entry(1, 2, {
        presentations: [
          { presentation_id: 7, limited: true, sellable: true, available: 2, committed: 0 },
          { presentation_id: 8, limited: true, sellable: false, available: 0, committed: 1, held_by: ['mesa 3'] },
        ],
      }),
    )
    const cart = [presentationLine(1, 7, 2)]
    expect(addCartLine(cart, presentationLine(1, 7), stock).status).toBe('exhausted')
    expect(addCartLine(cart, presentationLine(1, 8), stock).status).toBe('soldout')
    expect(presentationState(stock, [], 1, 7)).toMatchObject({ soldOut: false, remaining: 2 })
    expect(presentationState(stock, cart, 1, 7)).toMatchObject({ soldOut: true, remaining: 0 })
    expect(presentationState(stock, [], 1, 8)).toMatchObject({ soldOut: true, heldBy: 'Pedido en mesa 3' })
    expect(presentationState({}, [], 1, 7)).toBeNull()
  })
})

describe('combos', () => {
  const stock = map(entry(9, null, { source: 'combo' }), entry(2, 5), entry(3, 10))

  it('los componentes cuentan junto con lo vendido suelto', () => {
    const cart = [line(2, 2), comboLine(9, [[2, 1]], 2)]
    expect(cartUsage(cart, 2)).toBe(4)
    expect(cartProductIds(cart).sort()).toEqual([2, 9])
    expect(maxLineQuantity(stock, cart, line(2)).max).toBe(1)
  })

  it('limita por el componente que menos alcanza y suma el repetido', () => {
    expect(maxLineQuantity(stock, [], comboLine(9, [[2, 2], [3, 1]]))).toEqual({ max: 2, name: 'Producto 2' })
    expect(maxLineQuantity(stock, [], comboLine(9, [[2, 1], [2, 1]])).max).toBe(2)
    expect(addCartLine([line(2, 5)], comboLine(9, [[2, 1]]), stock).status).toBe('exhausted')
  })

  it('opción sin stock para lo que consume', () => {
    expect(comboOptionState(stock, [], 2, 6).soldOut).toBe(true)
    expect(comboOptionState(stock, [line(2, 5)], 2, 1).soldOut).toBe(true)
    expect(comboOptionState(stock, [], 3, 1).soldOut).toBe(false)
    expect(comboOptionState(stock, [], 99, 1)).toMatchObject({ soldOut: false, remaining: null })
  })
})

describe('+/- y cantidad escrita', () => {
  it('no sube del tope contando las otras líneas', () => {
    const cart = [line(1, 1), line(1, 1, 'nota')]
    expect(limitCartQuantity(cart, 0, 10, map(entry(1, 4)))).toMatchObject({ quantity: 3, capped: true })
  })

  it('bajar siempre se puede y no recorta lo que ya estaba', () => {
    const cart = [line(1, 5)]
    expect(limitCartQuantity(cart, 0, 4, map(entry(1, 0)))).toMatchObject({ quantity: 4, capped: false })
    expect(limitCartQuantity(cart, 0, 6, map(entry(1, 2)))).toMatchObject({ quantity: 5, capped: true })
  })

  it('sin disponibilidad conserva el tope guardado en la línea', () => {
    const cart = [{ ...line(1, 1), stock_limit: 3 }]
    expect(limitCartQuantity(cart, 0, 9, {})).toMatchObject({ quantity: 3, capped: true, legacyLimit: 3 })
    expect(limitCartQuantity([line(1, 1)], 0, 9, {})).toMatchObject({ quantity: 9, capped: false })
  })
})

describe('tarjeta de la carta', () => {
  const base = { product: product(1), cart: [], stockQuantity: 8, canSeeStock: true }

  it('agotado dice quién lo tiene', () => {
    expect(cardStock({ ...base, entry: entry(1, 0, { held_by: ['mesa 5'] }) })).toMatchObject({
      soldOut: true,
      label: 'Agotado',
      heldBy: 'Pedido en mesa 5',
    })
  })

  it('muestra lo disponible menos el carrito; sin permiso no muestra la cifra', () => {
    expect(cardStock({ ...base, cart: [line(1, 2)], entry: entry(1, 5) }).label).toBe('Stock: 3.00')
    expect(cardStock({ ...base, entry: entry(1, 5), canSeeStock: false }).label).toBe('Stock: —')
    expect(cardStock({ ...base, entry: entry(1, 0), canSeeStock: false }).label).toBe('Agotado')
    expect(cardStock({ ...base, entry: entry(1, 4, { source: 'recipe' }) }).label).toBe('Porciones: 4')
  })

  it('sin disponibilidad se comporta como antes y no bloquea', () => {
    expect(cardStock({ ...base, stockQuantity: 0 })).toMatchObject({ soldOut: false, label: 'Stock: 0.00' })
    expect(cardStock({ ...base, recipePortions: 0 })).toMatchObject({ soldOut: false, label: 'Porciones: 0', alert: true })
    expect(cardStock({ ...base, product: product(1, { manage_stock: false }) }).label).toBeNull()
  })
})

describe('mensajes de faltantes', () => {
  it('junta los dos chequeos sin repetir el mismo faltante', () => {
    const shortage = (productId: number, message: string) => ({
      message,
      product_id: productId,
      kind: 'product',
      available: 0,
      required: 1,
      lines: [0],
    })
    expect(
      shortageMessages([
        { ok: false, shortages: [shortage(1, 'A')] },
        null,
        { ok: false, shortages: [shortage(1, 'A otra vez'), shortage(2, 'B')] },
      ]),
    ).toEqual(['A', 'B'])
    expect(shortageMessages([{ ok: true, shortages: [] }, null])).toEqual([])
  })
})

describe('preselección de combo', () => {
  const groups = [
    { id: 1, name: 'Bebida', selection_type: 'single', items: [{ product_id: 10, default_quantity: 1 }, { product_id: 11, default_quantity: 1 }] },
  ] as never
  const picks = { 1: [{ product_id: 10, quantity: 1 }] }

  it('pasa a la opción que sí hay', () => {
    expect(skipSoldOutPicks(groups, picks, (id) => id === 10)[1]).toEqual([{ product_id: 11, quantity: 1 }])
  })

  it('no cambia nada si la elegida alcanza o si no queda ninguna', () => {
    expect(skipSoldOutPicks(groups, picks, () => false)).toBe(picks)
    expect(skipSoldOutPicks(groups, picks, () => true)).toBe(picks)
  })
})
