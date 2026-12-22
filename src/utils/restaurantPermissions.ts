import { isNativePrintAvailable } from '@/services/printers.service'

export type RestaurantFeature =
  | 'inicio'
  | 'productos'
  | 'modificadores'
  | 'mesas'
  | 'pos'
  | 'salas'
  | 'mesa'
  | 'comandas'
  | 'cerrar_mesa'
  | 'ventas'
  | 'caja'
  | 'reportes'
  | 'dashboard'
  | 'clientes'
  | 'repartidores'
  | 'insumos'
  | 'compras_insumos'
  | 'recetas'

/** Mapeo feature UI → permiso corto backend. */
const FEATURE_PERM: Record<RestaurantFeature, string> = {
  inicio: '',
  productos: 'g.p',
  modificadores: 'g.p',
  mesas: 'g.p',
  pos: 'p.u',
  salas: 't.v',
  mesa: 't.o',
  comandas: 'k.v',
  cerrar_mesa: 'o.ch',
  ventas: 'o.ch',
  caja: 'c.v',
  reportes: 'o.ch',
  dashboard: 'o.ch',
  clientes: 'o.ch',
  repartidores: 'd.v',
  insumos: 'sp.v', // además exige el módulo activado (ver useNavAccess)
  compras_insumos: 'sp.p',
  recetas: 'rc.v', // además exige el módulo activado
}

export function featureAllowed(permissions: string[] | null | undefined, feature: RestaurantFeature): boolean {
  if (!permissions || permissions.length === 0) return false
  // Inicio es la pantalla de entrada de TODO usuario con acceso a la app.
  if (feature === 'inicio') return true
  // Dashboard: solo administración (s.m); admin/supervisor por tipo de empleado se resuelve en
  // canAccessFeature, que conoce employeeType.
  if (feature === 'dashboard') return permissions.includes('s.m')
  // Reportes: solo administración (s.m); admin por tipo de empleado se resuelve en canAccessFeature.
  if (feature === 'reportes') return permissions.includes('s.m')
  if (feature === 'ventas') {
    return (
      permissions.includes('o.ch') ||
      permissions.includes('c.v') ||
      permissions.includes('s.m')
    )
  }
  // La pantalla de mesa es también donde se cobra: basta con abrir mesas (t.o) o cobrar (o.ch).
  if (feature === 'mesa') return permissions.includes('t.o') || permissions.includes('o.ch')
  if (feature === 'insumos') return permissions.includes('sp.v') || permissions.includes('sp.m')
  if (feature === 'recetas') return permissions.includes('rc.v') || permissions.includes('rc.m')
  const need = FEATURE_PERM[feature]
  return permissions.includes(need)
}

/** El Dashboard (métricas de toda la sucursal) lo ve quien puede administrar el restaurante (s.m). */
export function canViewDashboard(
  permissions: string[] | null | undefined,
  _employeeType?: string | null,
): boolean {
  return hasPermission(permissions, 's.m')
}

/** Como featureAllowed, pero con las reglas que dependen del tipo de empleado (Dashboard). */
export function canAccessFeature(
  permissions: string[] | null | undefined,
  feature: RestaurantFeature,
  employeeType?: string | null,
): boolean {
  if (!permissions || permissions.length === 0) return false
  if (feature === 'dashboard') return canViewDashboard(permissions, employeeType)
  if (feature === 'reportes') return canViewRestaurantReports(permissions, employeeType)
  return featureAllowed(permissions, feature)
}

export function hasPermission(permissions: string[] | null | undefined, perm: string): boolean {
  return !!permissions?.includes(perm)
}

/** Configuración de impresoras locales (comandas, precuenta, documentos) en app nativa. */
export function canConfigureDevicePrinters(
  permissions: string[] | null | undefined,
  employeeType?: string | null,
): boolean {
  if (!isNativePrintAvailable()) return false
  if (hasPermission(permissions, 's.m')) return true
  // Es una opción del equipo (no del negocio): cualquier persona con rol operativo configura sus impresoras.
  if (permissions && permissions.length > 0) return true
  const et = String(employeeType ?? '').toLowerCase()
  if (['waiter', 'mozo', 'cashier', 'cook', 'driver', 'admin', 'supervisor'].includes(et)) {
    return true
  }
  return (
    hasPermission(permissions, 't.o') ||
    hasPermission(permissions, 't.v') ||
    hasPermission(permissions, 'o.c') ||
    hasPermission(permissions, PERM_ORDERS_CHARGE) ||
    hasPermission(permissions, 'k.v') ||
    hasPermission(permissions, 'p.u')
  )
}

/** Pantalla Ajustes: administración del restaurante y/o impresoras del equipo. */
export function canAccessAppSettings(
  permissions: string[] | null | undefined,
  employeeType?: string | null,
): boolean {
  return hasPermission(permissions, 's.m') || canConfigureDevicePrinters(permissions, employeeType)
}

/** Permiso corto backend: cobrar / generar venta (restaurantperm.OrdersCharge). */
export const PERM_ORDERS_CHARGE = 'o.ch'

/** Anular comandas o ítems (restaurantperm.OrdersCancel; requiere PIN en API). */
export const PERM_ORDERS_CANCEL = 'o.cx'

const CANCEL_ORDER_EMPLOYEE_TYPES = new Set(['admin', 'supervisor', 'cashier', 'cajero', 'vendedor'])

/** Puede anular comandas o pedidos (cajero, admin, supervisor o quien tenga o.cx / s.m). */
export function canCancelComanda(
  permissions: string[] | null | undefined,
  employeeType?: string | null,
): boolean {
  // Con permisos en la sesión, mandan los permisos (un rol propio de Tukichef puede ser «cajero» sin poder anular).
  // El tipo de empleado solo se usa como respaldo para sesiones sin permisos cargados.
  if (permissions && permissions.length > 0) {
    return hasPermission(permissions, PERM_ORDERS_CANCEL) || hasPermission(permissions, 's.m')
  }
  const et = String(employeeType ?? '').toLowerCase()
  return CANCEL_ORDER_EMPLOYEE_TYPES.has(et)
}

/** Alias semántico: anular pedido completo usa los mismos permisos que anular comanda. */
export function canCancelOrder(
  permissions: string[] | null | undefined,
  employeeType?: string | null,
): boolean {
  return canCancelComanda(permissions, employeeType)
}

/** Modificar el precio de venta de un producto del catálogo al vender (restaurantperm.OrdersPrice). */
export const PERM_ORDERS_PRICE = 'o.pr'

/**
 * Puede cambiar el precio de venta de los productos registrados. No afecta a los productos manuales (su precio
 * siempre lo escribe quien vende). Administra (s.m) también puede; el servidor aplica la misma regla.
 */
export function canEditSalePrice(
  permissions: string[] | null | undefined,
  _employeeType?: string | null,
): boolean {
  return hasPermission(permissions, PERM_ORDERS_PRICE) || hasPermission(permissions, 's.m')
}

/** Descuento en cobro: mismo criterio que generar venta (no usa roles del panel tenant). */
export function canApplyCheckoutDiscount(
  permissions: string[] | null | undefined,
  _employeeType?: string | null,
): boolean {
  return hasPermission(permissions, 's.m') || hasPermission(permissions, PERM_ORDERS_CHARGE)
}

/** Cuentas y métodos de pago del restaurante (crear/editar/eliminar). */
export function canManageCashSettings(
  permissions: string[] | null | undefined,
  _employeeType?: string | null,
): boolean {
  return hasPermission(permissions, 's.m')
}

/** Ver saldos de cuentas bancarias/billeteras en Caja → Cuentas y métodos (permiso c.b). */
export function canViewBankAccountBalances(permissions: string[] | null | undefined): boolean {
  return hasPermission(permissions, 'c.b')
}

/**
 * Corregir el monto de apertura o eliminar una caja del historial.
 *
 * Solo el administrador: el personal con caja opera su turno, pero estas dos acciones tocan el
 * respaldo del dinero contado. Es la misma regla que aplica el backend (permiso «s.m» o empleado
 * admin), para no ofrecer un botón que después responda 403.
 *
 * `role` cubre al administrador del tenant que entra a Tukichef sin ser personal del
 * restaurante: no tiene permisos de restaurante, pero sí manda sobre la caja.
 */
export function canAdministerCashSessions(
  permissions: string[] | null | undefined,
  _employeeType?: string | null,
  role?: string | null,
): boolean {
  if (hasPermission(permissions, 's.m')) return true
  return String(role ?? '').trim().toLowerCase() === 'administrador'
}

/** Ver configuración global de caja (cajero: solo lectura). */
export function canViewCashSettings(
  permissions: string[] | null | undefined,
  employeeType?: string | null,
): boolean {
  return canManageCashSettings(permissions, employeeType) || hasPermission(permissions, 'c.v')
}

/**
 * Sección Reportes del panel restaurante: solo el administrador (permiso de administración «s.m» o
 * empleado de tipo admin). El cajero, el mozo y el supervisor no la ven.
 */
export function canViewRestaurantReports(
  permissions: string[] | null | undefined,
  _employeeType?: string | null,
): boolean {
  return hasPermission(permissions, 's.m')
}

/** Historial y reportes de todas las sesiones de la sucursal. */
export function canViewAllCashSessions(
  permissions: string[] | null | undefined,
  employeeType?: string | null,
): boolean {
  return canManageCashSettings(permissions, employeeType)
}

/** Ruta inicial tras login: la pantalla Inicio, igual para todos los roles. */
export function defaultRouteForPermissions(
  _permissions?: string[] | null,
  _employeeType?: string | null,
): string {
  return '/inicio'
}

/** Pantalla principal de trabajo del rol (la tarjeta destacada de Inicio). */
export function primaryRouteForPermissions(
  permissions: string[] | null | undefined,
  employeeType?: string | null,
): string {
  const et = String(employeeType ?? '').toLowerCase()
  if (canViewDashboard(permissions, employeeType)) {
    return '/dashboard'
  }

  // Orden por rol operativo típico (primer vista accesible gana).
  const orderByRole: Record<string, RestaurantFeature[]> = {
    cook: ['comandas'],
    cocinero: ['comandas'],
    waiter: ['salas', 'mesa', 'comandas', 'pos'],
    mozo: ['salas', 'mesa', 'comandas', 'pos'],
    cashier: ['pos', 'ventas', 'caja', 'salas', 'comandas'],
    cajero: ['pos', 'ventas', 'caja', 'salas', 'comandas'],
    vendedor: ['pos', 'ventas', 'caja', 'salas', 'comandas'],
    driver: ['repartidores', 'comandas'],
  }

  const roleFeatures = orderByRole[et]
  if (roleFeatures) {
    for (const feature of roleFeatures) {
      if (featureAllowed(permissions, feature)) {
        return featureToRoute(feature)
      }
    }
  }

  const fallback: { feature: RestaurantFeature; route: string }[] = [
    { feature: 'pos', route: '/pos' },
    { feature: 'salas', route: '/salas' },
    { feature: 'comandas', route: '/comandas' },
    { feature: 'dashboard', route: '/dashboard' },
    { feature: 'ventas', route: '/ventas' },
    { feature: 'caja', route: '/caja' },
    { feature: 'reportes', route: '/reportes' },
    { feature: 'productos', route: '/productos' },
    { feature: 'clientes', route: '/clientes' },
    { feature: 'repartidores', route: '/repartidores' },
    { feature: 'mesas', route: '/mesas' },
  ]
  for (const { feature, route } of fallback) {
    if (featureAllowed(permissions, feature)) return route
  }
  return '/comandas'
}

function featureToRoute(feature: RestaurantFeature): string {
  const map: Record<RestaurantFeature, string> = {
    inicio: '/inicio',
    productos: '/productos',
    modificadores: '/modificadores',
    mesas: '/mesas',
    pos: '/pos',
    salas: '/salas',
    mesa: '/salas',
    comandas: '/comandas',
    cerrar_mesa: '/salas',
    ventas: '/ventas',
    caja: '/caja',
    reportes: '/reportes',
    dashboard: '/dashboard',
    clientes: '/clientes',
    repartidores: '/repartidores',
    insumos: '/insumos',
    compras_insumos: '/compras-insumos',
    recetas: '/recetas',
  }
  return map[feature] ?? '/comandas'
}

export const EMPLOYEE_TYPE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  supervisor: 'Supervisor',
  cashier: 'Cajero',
  waiter: 'Mozo',
  cook: 'Cocinero',
  driver: 'Repartidor',
}
