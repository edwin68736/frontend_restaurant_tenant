import { describe, expect, it } from 'vitest'
import { canEditSalePrice } from './restaurantPermissions'
import { canEditCartLinePrice, createCatalogCartLine, createManualCartLine } from './posCart'
import type { Product } from '@/services/products.service'

const product = (sale_price: number) => ({ id: 1, name: 'Pollo', sale_price }) as unknown as Product

describe('permiso de modificar precio de venta (o.pr)', () => {
  it('lo da o.pr o administrar (s.m); sin ellos no', () => {
    expect(canEditSalePrice(['o.pr'])).toBe(true)
    expect(canEditSalePrice(['s.m'])).toBe(true)
    expect(canEditSalePrice(['t.o', 'o.c', 'o.ch', 'p.u'])).toBe(false)
    expect(canEditSalePrice([])).toBe(false)
    expect(canEditSalePrice(null)).toBe(false)
  })

  it('producto del catálogo: bloqueado sin permiso, editable con permiso', () => {
    const line = createCatalogCartLine(product(20))
    expect(canEditCartLinePrice(line, false)).toBe(false)
    expect(canEditCartLinePrice(line, true)).toBe(true)
  })

  it('producto manual: siempre editable, tenga o no el permiso', () => {
    const line = createManualCartLine({ description: 'Servicio', unit_price: 5 })
    expect(canEditCartLinePrice(line, false)).toBe(true)
  })

  it('producto del catálogo sin precio configurado: editable aun sin permiso (si no, no se podría vender)', () => {
    const line = createCatalogCartLine(product(0))
    expect(canEditCartLinePrice(line, false)).toBe(true)
  })
})
