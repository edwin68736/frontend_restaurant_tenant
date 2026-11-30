import api from './api'
import type { OrderItemInput } from './restaurant.service'
import type { ProductAvailability, StockCheck } from '@/utils/availability'

const BASE = '/api/restaurant/availability'
const params = (branchId?: number) => ({ branch_id: branchId || undefined })

/** Máximo de productos por consulta (límite del servidor). */
export const AVAILABILITY_BATCH = 200

export const availabilityService = {
  list: (productIds: number[], branchId?: number) =>
    api
      .get<{ data: ProductAvailability[] }>(BASE, { params: { ...params(branchId), product_ids: productIds.join(',') } })
      .then((r) => (Array.isArray(r.data?.data) ? r.data.data : [])),

  /** `order`: solo el carrito contra lo libre. `bill`: lo ya pedido en la sesión + carrito contra el saldo real. */
  check: (body: { session_id?: number; for: 'order' | 'bill'; items: OrderItemInput[] }, branchId?: number) =>
    api.post<{ data: StockCheck }>(`${BASE}/check`, body, { params: params(branchId) }).then((r) => r.data.data),
}
