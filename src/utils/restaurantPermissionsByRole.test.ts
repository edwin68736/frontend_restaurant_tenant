import { describe, expect, it } from 'vitest'
import {
  canAdministerCashSessions,
  canApplyCheckoutDiscount,
  canManageCashSettings,
  canViewBankAccountBalances,
  canViewDashboard,
  canViewRestaurantReports,
} from './restaurantPermissions'

// El tipo de empleado ya no da acceso por sí solo: mandan los permisos del rol (editable).
describe('permisos por rol, no por tipo', () => {
  it('un admin cuyo rol se editó sin s.m ya no ve dashboard, reportes ni administra cajas', () => {
    const perms = ['t.v', 'o.ch']
    expect(canViewDashboard(perms, 'admin')).toBe(false)
    expect(canViewRestaurantReports(perms, 'admin')).toBe(false)
    expect(canManageCashSettings(perms, 'admin')).toBe(false)
    expect(canAdministerCashSessions(perms, 'admin', null)).toBe(false)
  })

  it('s.m abre dashboard, reportes y administración de caja', () => {
    const perms = ['s.m']
    expect(canViewDashboard(perms)).toBe(true)
    expect(canViewRestaurantReports(perms)).toBe(true)
    expect(canManageCashSettings(perms)).toBe(true)
    expect(canAdministerCashSessions(perms)).toBe(true)
  })

  it('los saldos de cuentas dependen de c.b (el supervisor, con s.m, no los ve por defecto)', () => {
    expect(canViewBankAccountBalances(['s.m'])).toBe(false)
    expect(canViewBankAccountBalances(['s.m', 'c.b'])).toBe(true)
  })

  it('el descuento en cobro sale de cobrar (o.ch) o administrar (s.m)', () => {
    expect(canApplyCheckoutDiscount(['t.o'], 'admin')).toBe(false)
    expect(canApplyCheckoutDiscount(['o.ch'])).toBe(true)
    expect(canApplyCheckoutDiscount(['s.m'])).toBe(true)
  })
})
