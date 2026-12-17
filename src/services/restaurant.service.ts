import api from './api'
import { idempotencyKeyFor, releaseIdempotencyKey } from '@/utils/idempotencyKey'

export interface Floor {
  id: number
  name: string
  sort_order: number
  active: boolean
}

export interface RestaurantTable {
  id: number
  floor_id: number
  floor_name?: string
  name: string
  capacity: number
  status: string
  active: boolean
  session_id?: number | null
  total_amount?: number
  waiter_name?: string
  /** Nota escrita al abrir la mesa. */
  session_notes?: string
}

export interface StaffOption {
  id: number
  user_id: number
  employee_type: string
  display_name: string
  staff_code?: string
}

export interface RestaurantStaffManagementRow {
  user_id: number
  name: string
  email: string
  active: boolean
  staff_id?: number
  employee_type: string
  display_name: string
  staff_code: string
  has_pin: boolean
  staff_active: boolean
  profile_complete?: boolean
  branch_ids?: number[]
  branch_names?: string[]
  role_edit_locked?: boolean
  /** Rol de Tukichef asignado (de sistema o propio). Ausente solo en filas antiguas sin migrar. */
  role_id?: number
  /** Solo en el listado de eliminados. */
  deleted_at?: string
  /** Solo en el listado de eliminados: true si es un operativo de Tukichef (restaurable aquí). */
  restorable?: boolean
}

export interface RestaurantRole {
  id: number
  name: string
  description: string
  base_type: string
  is_system: boolean
  permissions: string[]
  staff_count: number
  /** Rol de sistema con permisos distintos a los originales (se puede restaurar). */
  modified?: boolean
}

export interface RestaurantPermissionDef {
  Key: string
  Module: string
  Action: string
  Label: string
}

export type RestaurantRoleInput = {
  name: string
  description?: string
  base_type: string
  permissions: string[]
}

export const RESTAURANT_EMPLOYEE_TYPES = [
  { value: '', label: 'Sin acceso restaurante' },
  { value: 'admin', label: 'Administrador' },
  { value: 'supervisor', label: 'Supervisor' },
  { value: 'cashier', label: 'Cajero' },
  { value: 'waiter', label: 'Mozo' },
  { value: 'cook', label: 'Cocinero' },
  { value: 'driver', label: 'Repartidor / Delivery' },
] as const

export interface SessionDetail {
  id: number
  table_id: number | null
  table_name?: string
  floor_name?: string
  waiter_name?: string
  driver_name?: string
  contact_name?: string
  guests: number
  opened_at: string
  status: string
  order_code?: string
  order_type?: string
  order_status?: string
  contact_id?: number | null
  customer_name?: string
  customer_phone?: string
  delivery_driver_id?: number | null
  delivery_address?: string
  delivery_reference?: string
  estimated_minutes?: number
  total_amount: number
  notes?: string
  orders: {
    id: number
    order_number: number
    notes: string
    printed_at?: string | null
    printed_by_id?: number | null
    created_at?: string
    comandas: Comanda[]
  }[]
}

export interface Comanda {
  id: number
  order_id: number
  session_id: number
  product_id?: number
  product_name: string
  product_code?: string
  quantity: number
  unit_price: number
  notes?: string
  modifiers_json?: string
  igv_affectation_type?: string
  price_includes_igv?: boolean
  status: string
  cancelled_at?: string | null
  preparation_area?: string
  printed?: boolean
  printed_at?: string | null
  created_at?: string
  /** Agrupa las N comandas explotadas de un mismo combo — deben cobrarse juntas al dividir cuenta. */
  combo_parent_key?: string
  /** Snapshot del combo dueño (combo_price/combo_quantity/...): el precio real del grupo, ya que
   *  cada comanda-componente vale 0 por su cuenta (ver combo_parent_key). */
  combo_json?: string
  /** No-null = ya incluida en un cobro (parcial o total). Independiente de `status` (cocina). */
  billed_at?: string | null
}

/** Línea de cocina con contexto del pedido (GET /kitchen). */
export interface KitchenComanda extends Comanda {
  order_number?: number
  order_code?: string
  order_type?: string
  order_status?: string
  table_id?: number | null
  table_name?: string
  floor_name?: string
  customer_name?: string
  customer_phone?: string
  delivery_address?: string
  waiter_name?: string
  driver_name?: string
  session_opened_at?: string
}

/** Comanda anulada con contexto de pedido/mesa (GET /comandas/cancelled). */
export interface CancelledComanda extends KitchenComanda {
  cancel_reason?: string
  cancelled_by_name?: string
}

export interface OrderItemInput {
  product_id?: number
  product_code?: string
  product_name: string
  quantity: number
  unit_price: number
  notes?: string
  modifiers_json?: string
  igv_affectation_type?: string
  price_includes_igv?: boolean
}

export interface RestaurantSettingsPayload {
  has_deletion_pin: boolean
  /** Recargo al consumo activo en el tenant (DL 25988). */
  service_charge_enabled?: boolean
  /** % sobre el valor de venta sin IGV (0 < r ≤ 13). */
  service_charge_rate?: number
}

export const restaurantService = {
  getSettings: () =>
    api.get<RestaurantSettingsPayload>('/api/restaurant/settings').then((r) => r.data),

  updateSettings: (data: { deletion_pin: string }) =>
    api.put<{ success: boolean }>('/api/restaurant/settings', data).then((r) => r.data),

  listRoles: () =>
    api.get<{ data: RestaurantRole[] }>('/api/restaurant/roles').then((r) => r.data.data ?? []),

  getPermissionCatalog: () =>
    api
      .get<{ data: RestaurantPermissionDef[]; base_types: string[] }>('/api/restaurant/permissions/catalog')
      .then((r) => r.data),

  createRole: (body: RestaurantRoleInput) =>
    api.post<{ data: RestaurantRole }>('/api/restaurant/roles', body).then((r) => r.data.data),

  updateRole: (id: number, body: RestaurantRoleInput) =>
    api.put<{ data: RestaurantRole }>(`/api/restaurant/roles/${id}`, body).then((r) => r.data.data),

  restoreRole: (id: number) =>
    api.post<{ data: RestaurantRole }>(`/api/restaurant/roles/${id}/restore`).then((r) => r.data.data),

  deleteRole: (id: number) => api.delete(`/api/restaurant/roles/${id}`).then((r) => r.data),

  listStaffManagement: (deleted = false) =>
    api
      .get<{ data: RestaurantStaffManagementRow[] }>('/api/restaurant/staff/management', {
        params: deleted ? { deleted: 1 } : undefined,
      })
      .then((r) => r.data.data ?? r.data ?? []),

  createStaffUser: (body: {
    name: string
    email: string
    phone?: string
    employee_type: string
    pin: string
    staff_code?: string
    display_name?: string
    branch_ids: number[]
    /** El correo es de un usuario eliminado: liberarlo y crear uno nuevo (el eliminado conserva su historial). */
    replace_deleted?: boolean
    /** Rol propio de Tukichef; ausente = plantilla por tipo. */
    role_id?: number
  }) =>
    api.post<{ success: boolean; data: RestaurantStaffManagementRow }>('/api/restaurant/staff/users', body).then((r) => r.data),

  /** Reactiva a un usuario operativo eliminado (mismo id e historial). Exige PIN nuevo. */
  restoreStaffUser: (
    userId: number,
    body: {
      name: string
      phone?: string
      employee_type: string
      pin: string
      staff_code?: string
      display_name?: string
      branch_ids: number[]
    },
  ) =>
    api
      .post<{ success: boolean; data: RestaurantStaffManagementRow }>(`/api/restaurant/staff/users/${userId}/restore`, body)
      .then((r) => r.data),

  setUserStaff: (
    userId: number,
    body: {
      employee_type: string
      pin?: string
      clear_pin?: boolean
      staff_code?: string
      display_name?: string
      branch_ids?: number[]
      /** Ausente = no tocar; 0 = volver a la plantilla por tipo; >0 = rol propio. */
      role_id?: number
    },
  ) =>
    api
      .put<{ success: boolean; has_pin?: boolean }>(`/api/restaurant/users/${userId}/staff`, body)
      .then((r) => r.data),

  /** Devuelve false si no hay PIN (muestra toast y no abre el modal de anulación). */
  ensureDeletionPinConfigured: async (): Promise<boolean> => {
    const { has_deletion_pin } = await restaurantService.getSettings()
    return has_deletion_pin
  },

  listFloors: () => api.get<{ data: Floor[] }>('/api/restaurant/floors').then((r) => r.data.data ?? r.data ?? []),
  createFloor: (data: { name: string; sort_order?: number }) =>
    api.post('/api/restaurant/floors', data).then((r) => r.data),
  updateFloor: (id: number, data: { name?: string; sort_order?: number; active?: boolean }) =>
    api.put(`/api/restaurant/floors/${id}`, data).then((r) => r.data),
  deleteFloor: (id: number) => api.delete(`/api/restaurant/floors/${id}`).then((r) => r.data),

  listTables: (floor_id?: number) =>
    api.get<{ data: RestaurantTable[] }>('/api/restaurant/tables', { params: { floor_id } }).then((r) => r.data.data ?? r.data ?? []),
  createTable: (data: { floor_id: number; name: string; capacity: number }) =>
    api.post('/api/restaurant/tables', data).then((r) => r.data),
  updateTable: (id: number, data: { floor_id?: number; name?: string; capacity?: number; active?: boolean }) =>
    api.put(`/api/restaurant/tables/${id}`, data).then((r) => r.data),
  deleteTable: (id: number) => api.delete(`/api/restaurant/tables/${id}`).then((r) => r.data),
  getTableSession: (tableId: number) =>
    api.get<{ data: SessionDetail }>(`/api/restaurant/tables/${tableId}/session`).then((r) => r.data.data),

  listStaff: () =>
    api.get<{ data: StaffOption[] }>('/api/restaurant/staff').then((r) => {
      const rows = (r.data.data ?? r.data ?? []) as Array<{
        id: number
        user_id: number
        employee_type: string
        display_name?: string
        staff_code?: string
      }>
      return rows.map((s) => ({
        id: s.id,
        user_id: s.user_id,
        employee_type: s.employee_type,
        display_name: s.display_name || s.staff_code || `#${s.id}`,
        staff_code: s.staff_code,
      }))
    }),

  openSession: (data: {
    table_id?: number | null
    staff_id?: number | null
    guests?: number
    notes?: string
    order_type?: string
    contact_id?: number | null
    customer_name?: string
    customer_phone?: string
    delivery_driver_id?: number | null
    delivery_address?: string
    delivery_reference?: string
    estimated_minutes?: number
    save_as_draft?: boolean
  }) =>
    api.post<{ success: boolean; data: { id: number; order_code?: string } }>('/api/restaurant/sessions', data).then((r) => r.data),

  listOpenOrders: (orderType = 'all') =>
    api
      .get<{ data: import('@/types/restaurantOrder').RestaurantOrderSummary[] }>('/api/restaurant/orders', {
        params: { order_type: orderType === 'all' ? undefined : orderType },
      })
      .then((r) => r.data.data ?? []),

  updateSession: (sessionId: number, data: Record<string, unknown>) =>
    api.patch(`/api/restaurant/sessions/${sessionId}`, data).then((r) => r.data),

  /** Mueve una sesión abierta a otra mesa (cliente se cambia de mesa). */
  moveSessionTable: (sessionId: number, tableId: number) =>
    api.patch(`/api/restaurant/sessions/${sessionId}/table`, { table_id: tableId }).then((r) => r.data),

  updateOrderStatus: (sessionId: number, orderStatus: string) =>
    api.put(`/api/restaurant/sessions/${sessionId}/order-status`, { order_status: orderStatus }).then((r) => r.data),

  getPrecuenta: (sessionId: number) =>
    api
      .get<{ data: import('@/types/restaurantOrder').PrecuentaPayload }>(`/api/restaurant/sessions/${sessionId}/precuenta`)
      .then((r) => r.data.data),

  listDeliveryDrivers: (activeOnly = true) =>
    api
      .get<{ data: import('@/types/restaurantOrder').DeliveryDriver[] }>('/api/restaurant/delivery-drivers', {
        params: { active_only: activeOnly ? 'true' : 'false' },
      })
      .then((r) => r.data.data ?? []),

  listDeliveryCompanies: (activeOnly = true) =>
    api
      .get<{ data: import('@/types/restaurantOrder').DeliveryCompany[] }>('/api/restaurant/delivery-companies', {
        params: { active_only: activeOnly ? 'true' : 'false' },
      })
      .then((r) => r.data.data ?? []),

  createDeliveryCompany: (data: { name: string }) =>
    api.post('/api/restaurant/delivery-companies', data).then((r) => r.data),

  updateDeliveryCompany: (
    id: number,
    data: { name: string; active?: boolean; sort_order?: number },
  ) => api.put(`/api/restaurant/delivery-companies/${id}`, data).then((r) => r.data),

  deleteDeliveryCompany: (id: number) =>
    api.delete(`/api/restaurant/delivery-companies/${id}`).then((r) => r.data),

  createDeliveryDriver: (data: {
    name: string
    phone?: string
    vehicle_type?: string
    plate?: string
    notes?: string
    delivery_company_id?: number | null
  }) => api.post('/api/restaurant/delivery-drivers', data).then((r) => r.data),

  updateDeliveryDriver: (
    id: number,
    data: {
      name: string
      phone?: string
      vehicle_type?: string
      plate?: string
      notes?: string
      active?: boolean
      delivery_company_id?: number | null
    },
  ) => api.put(`/api/restaurant/delivery-drivers/${id}`, data).then((r) => r.data),

  deleteDeliveryDriver: (id: number) => api.delete(`/api/restaurant/delivery-drivers/${id}`).then((r) => r.data),
  getSession: (sessionId: number) =>
    api.get<{ data: SessionDetail }>(`/api/restaurant/sessions/${sessionId}`).then((r) => r.data.data),
  cancelSession: (sessionId: number, reason: string, pin: string) =>
    api.post(`/api/restaurant/sessions/${sessionId}/cancel`, { reason, pin }).then((r) => r.data),
  cancelAllComandas: (
    sessionId: number,
    data: { reason: string; pin: string; order_id?: number },
  ) =>
    api
      .post<{ success: boolean; data: { cancelled_count: number } }>(
        `/api/restaurant/sessions/${sessionId}/cancel-comandas`,
        data,
      )
      .then((r) => r.data),
  addOrder: (sessionId: number, data: { staff_id?: number; notes?: string; items: OrderItemInput[] }) =>
    api.post(`/api/restaurant/sessions/${sessionId}/orders`, data).then((r) => r.data),
  billSession: (sessionId: number, data: {
    series_id: number
    doc_type: string
    currency?: string
    contact_id?: number | null
    cash_session_id?: number | null
    issue_date?: string
    close_session?: boolean
    discount_mode?: 'percent' | 'amount'
    discount_value?: number
    discount_amount?: number
    /** Recargo al consumo: el servidor toma el % de la configuración y lo suma al total. */
    apply_service_charge?: boolean
    /** Texto adicional del comprobante. */
    fiscal_observations?: string
    /** Venta «por consumo»: el comprobante imprime una sola línea con este texto y el total. Vacío = detallado. */
    print_consumption_label?: string
    payments: { method: string; amount: number; reference?: string; notes?: string; destination_account_id?: number }[]
    /** Dividir cuenta: factura solo estas comandas (deben estar pendientes). Vacío = todo lo pendiente. */
    comanda_ids?: number[]
    /** Dividir cuenta con cantidades parciales por línea (una comanda no puede ir también en comanda_ids). */
    comanda_splits?: { comanda_id: number; quantity: number }[]
  }) => {
    // Clave por intento de cobro: si la respuesta se pierde y el cajero reintenta, el servidor
    // devuelve la venta ya creada en vez de registrar otra (ver utils/idempotencyKey.ts).
    const scope = `bill:${sessionId}`
    return api
      .post<{ success: boolean; data: { id: number; number: string; total: number }; print_data?: import('@/types/printData').PrintData }>(
        `/api/restaurant/sessions/${sessionId}/bill`,
        { ...data, idempotency_key: idempotencyKeyFor(scope, data) },
      )
      .then((r) => {
        releaseIdempotencyKey(scope)
        return r.data
      })
  },

  // Checkout compuesto del POS de venta rápida: 1 request en vez de openSession→addOrder→getSession→billSession.
  posCheckout: (data: {
    session_id?: number | null
    order_type?: string
    guests?: number
    notes?: string
    contact_id?: number | null
    customer_name?: string
    customer_phone?: string
    delivery_driver_id?: number | null
    delivery_address?: string
    delivery_reference?: string
    estimated_minutes?: number
    staff_id?: number | null
    items: OrderItemInput[]
    series_id: number
    doc_type: string
    currency?: string
    issue_date?: string
    cash_session_id?: number | null
    discount_mode?: 'percent' | 'amount'
    discount_value?: number
    discount_amount?: number
    /** Recargo al consumo: el servidor toma el % de la configuración y lo suma al total. */
    apply_service_charge?: boolean
    /** Texto adicional del comprobante. */
    fiscal_observations?: string
    /** Venta «por consumo»: el comprobante imprime una sola línea con este texto y el total. Vacío = detallado. */
    print_consumption_label?: string
    payments: { method: string; amount: number; reference?: string; notes?: string; destination_account_id?: number }[]
  }) =>
    api
      .post<{ success: boolean; data: { id: number; number: string; total: number }; print_data?: import('@/types/printData').PrintData }>(
        `/api/restaurant/pos/checkout`,
        // Clave por intento de cobro (ver utils/idempotencyKey.ts): un reintento tras respuesta
        // perdida devuelve la venta ya creada, no una segunda.
        { ...data, idempotency_key: idempotencyKeyFor('pos-checkout', data) },
      )
      .then((r) => {
        releaseIdempotencyKey('pos-checkout')
        return r.data
      }),

  closeSession: (sessionId: number) =>
    api.post(`/api/restaurant/sessions/${sessionId}/close`).then((r) => r.data),

  updateComandaNotes: (comandaId: number, notes: string) =>
    api.patch(`/api/restaurant/comandas/${comandaId}/notes`, { notes }).then((r) => r.data),

  updateComandaStatus: (comandaId: number, status: string) =>
    api.put(`/api/restaurant/comandas/${comandaId}/status`, { status }).then((r) => r.data),
  printComanda: (comandaId: number) => api.post(`/api/restaurant/comandas/${comandaId}/print`).then((r) => r.data),
  markTableOrderPrinted: (tableOrderId: number) =>
    api.post(`/api/restaurant/table-orders/${tableOrderId}/printed`).then((r) => r.data),
  cancelComanda: (comandaId: number, reason: string, pin: string) =>
    api.delete(`/api/restaurant/comandas/${comandaId}`, { data: { reason, pin } }).then((r) => r.data),

  listCancelledComandas: (params: { from?: string; to?: string; q?: string; page?: number; per_page?: number }) =>
    api
      .get<{ data: CancelledComanda[]; total: number }>('/api/restaurant/comandas/cancelled', { params })
      .then((r) => ({ data: r.data.data ?? [], total: r.data.total ?? 0 })),

  getKitchen: () =>
    api.get<{ data: KitchenComanda[] }>('/api/restaurant/kitchen').then((r) => r.data.data ?? r.data ?? []),
}
