import { useCallback } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useFeatures } from '@/contexts/FeatureContext'
import type { RestaurantFeature } from '@/utils/restaurantPermissions'

/**
 * Acceso a una pantalla del menú: permiso del usuario Y, en las que dependen de un módulo que el negocio debe tener activado
 * (insumos y recetas), la capacidad que anuncia el servidor. Usar esto, no `canAccess`, para armar menús y proteger rutas.
 */
export function useNavAccess() {
  const { canAccess, hasModule } = useAuth()
  const { hasFeature } = useFeatures()
  return useCallback(
    (feature: RestaurantFeature) => {
      if (!canAccess(feature)) return false
      // Módulos de plan de Tukichef (del JWT). Una sesión iniciada antes del despliegue no los trae hasta renovar el token.
      if (feature === 'repartidores' && !hasModule('restaurant_delivery')) return false
      if ((feature === 'insumos' || feature === 'recetas' || feature === 'compras_insumos') && !hasModule('restaurant_supplies')) return false
      if (feature === 'insumos' || feature === 'recetas') return hasFeature('restaurant_recipes')
      // Las compras además exigen que el negocio tenga el módulo de compras.
      if (feature === 'compras_insumos') return hasFeature('restaurant_recipes') && hasModule('purchases')
      return true
    },
    [canAccess, hasFeature, hasModule],
  )
}
