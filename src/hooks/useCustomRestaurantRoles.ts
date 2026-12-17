import { useEffect, useState } from 'react'
import { restaurantService, type RestaurantRole } from '@/services/restaurant.service'

/** Roles propios (no de sistema) de Tukichef, para los selectores de personal. Falla en silencio: sin roles, el selector no aparece. */
export function useCustomRestaurantRoles(): RestaurantRole[] {
  const [roles, setRoles] = useState<RestaurantRole[]>([])
  useEffect(() => {
    let alive = true
    restaurantService
      .listRoles()
      .then((r) => {
        if (alive) setRoles(r.filter((x) => !x.is_system))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  return roles
}
