import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { toast } from 'sonner'
import { AVAILABILITY_BATCH, availabilityService } from '@/services/availability.service'
import type { OrderItemInput } from '@/services/restaurant.service'
import {
  addCartLine,
  limitCartQuantity,
  shortageMessages,
  type AvailabilityMap,
  type StockCheck,
} from '@/utils/availability'
import type { CatalogCartLine, PosCartLine } from '@/utils/posCart'

type Store = { branch: number; map: AvailabilityMap }
const EMPTY: AvailabilityMap = {}

/**
 * Disponibilidad de los productos en pantalla (`productIds`) en la sucursal. Consulta los que van apareciendo; `refresh` vuelve a
 * pedirlos todos. Si la consulta falla, esos productos quedan sin dato y no se bloquea nada.
 */
export function useStockAvailability(branchId: number | undefined, productIds: number[]) {
  const branch = branchId ?? 0
  const store = useRef<Store>({ branch: 0, map: EMPTY })
  const [snapshot, setSnapshot] = useState<Store>({ branch: 0, map: EMPTY })
  const sequence = useRef(0)
  const latest = useRef(new Map<number, number>())
  const idsRef = useRef(productIds)
  useLayoutEffect(() => {
    idsRef.current = productIds
  })

  const load = useCallback(
    async (list: number[]): Promise<void> => {
      const ids = [...new Set(list)].filter((id) => id > 0)
      if (!branch || ids.length === 0) return
      if (store.current.branch !== branch) store.current = { branch, map: EMPTY }
      const n = ++sequence.current
      for (const id of ids) latest.current.set(id, n)

      for (let i = 0; i < ids.length; i += AVAILABILITY_BATCH) {
        const batch = ids.slice(i, i + AVAILABILITY_BATCH)
        const rows = await availabilityService.list(batch, branch).catch(() => [])
        if (store.current.branch !== branch) return
        const map = { ...store.current.map }
        // Una consulta posterior del mismo producto manda sobre esta.
        for (const id of batch) if (latest.current.get(id) === n) delete map[id]
        for (const row of rows) if (latest.current.get(row.product_id) === n) map[row.product_id] = row
        store.current = { branch, map }
        setSnapshot(store.current)
      }
    },
    [branch],
  )

  const seen = useRef<{ branch: number; ids: Set<number> }>({ branch: 0, ids: new Set() })
  const idsKey = productIds.join(',')
  useEffect(() => {
    const previous = seen.current.branch === branch ? seen.current.ids : new Set<number>()
    seen.current = { branch, ids: new Set(idsRef.current) }
    void load(idsRef.current.filter((id) => !previous.has(id)))
  }, [branch, idsKey, load])

  /** Vuelve a pedir lo visible y el carrito; lo demás se olvida para no decidir con datos viejos. */
  const refresh = useCallback(() => {
    if (store.current.branch === branch) {
      const keep = new Set(idsRef.current)
      const map = Object.fromEntries(Object.entries(store.current.map).filter(([id]) => keep.has(Number(id))))
      store.current = { branch, map }
      setSnapshot(store.current)
    }
    void load(idsRef.current)
  }, [branch, load])

  /** Valor vigente, también justo después de `load` (antes del siguiente render). */
  const getMap = useCallback(() => (store.current.branch === branch ? store.current.map : EMPTY), [branch])

  return { availability: snapshot.branch === branch ? snapshot.map : EMPTY, getMap, load, refresh }
}

/** Agregar y cambiar cantidades en el carrito sin pasar de lo disponible, con su aviso. */
export function useStockLimitedCart(
  cart: PosCartLine[],
  setCart: Dispatch<SetStateAction<PosCartLine[]>>,
  getMap: () => AvailabilityMap,
) {
  const cartRef = useRef(cart)
  useLayoutEffect(() => {
    cartRef.current = cart
  }, [cart])

  /** null = no se agregó (ya se avisó). */
  const addLine = useCallback(
    (line: CatalogCartLine): { merged: boolean } | null => {
      const result = addCartLine(cartRef.current, line, getMap())
      if (result.status === 'soldout') {
        toast.warning(`«${result.name}» sin stock`)
        return null
      }
      if (result.status === 'exhausted') {
        toast.warning(`Ya está en el carrito todo el stock disponible de «${result.name}»`)
        return null
      }
      if (result.status === 'capped') {
        toast.warning(
          line.stock_limit !== undefined
            ? `Stock máximo de «${result.name}»: ${line.stock_limit}`
            : `No hay más stock de «${result.name}»`,
        )
      }
      cartRef.current = result.cart
      setCart(result.cart)
      return { merged: result.merged }
    },
    [getMap, setCart],
  )

  const limitQuantity = useCallback(
    (index: number, requested: number): number => {
      const r = limitCartQuantity(cartRef.current, index, requested, getMap())
      if (r.capped) {
        toast.warning(
          r.legacyLimit !== undefined ? `Stock máximo de «${r.name}»: ${r.legacyLimit}` : `No hay más stock de «${r.name}»`,
        )
      }
      return r.quantity
    },
    [getMap],
  )

  return { addLine, limitQuantity }
}

/**
 * Revisión antes de abrir el cobro o la precuenta: el carrito sin enviar contra lo libre, y lo ya pedido + carrito contra el saldo.
 * Muestra todos los faltantes y devuelve false. Si el servidor no responde la revisión, deja continuar.
 */
export async function verifyCartStock(args: {
  branchId?: number
  sessionId: number | null | undefined
  items: OrderItemInput[]
}): Promise<boolean> {
  const { branchId, items } = args
  const sessionId = args.sessionId || undefined
  const kinds: ('order' | 'bill')[] = []
  if (items.length > 0) kinds.push('order')
  if (items.length > 0 || sessionId) kinds.push('bill')

  const checks: (StockCheck | null)[] = []
  for (const kind of kinds) {
    checks.push(await availabilityService.check({ session_id: sessionId, for: kind, items }, branchId).catch(() => null))
  }
  const messages = shortageMessages(checks)
  if (messages.length === 0) return true
  toast.error(messages.join('\n'), { duration: 10000, style: { whiteSpace: 'pre-line' } })
  return false
}
