import { useEffect, useState } from 'react'
import { restaurantService, type RestaurantRole } from '@/services/restaurant.service'

export interface RestaurantRolesState {
  /** Todos los roles de Tukichef: los 6 de sistema y los propios. */
  roles: RestaurantRole[]
  /** true cuando la carga terminó (con o sin error). */
  loaded: boolean
  /** true si la carga falló: no se debe guardar personal sin poder elegir rol. */
  failed: boolean
}

/** Rol de sistema que corresponde a un tipo de empleado (para personal que aún no tiene rol asignado). */
export function systemRoleForType(roles: RestaurantRole[], employeeType: string | null | undefined): RestaurantRole | undefined {
  const et = String(employeeType ?? '').toLowerCase()
  return roles.find((r) => r.is_system && r.base_type === et)
}

/** Roles de Tukichef para los selectores de personal. */
export function useRestaurantRoles(): RestaurantRolesState {
  const [state, setState] = useState<RestaurantRolesState>({ roles: [], loaded: false, failed: false })
  useEffect(() => {
    let alive = true
    restaurantService
      .listRoles()
      .then((r) => {
        if (alive) setState({ roles: r, loaded: true, failed: false })
      })
      .catch(() => {
        if (alive) setState({ roles: [], loaded: true, failed: true })
      })
    return () => {
      alive = false
    }
  }, [])
  return state
}
