import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ComandasCancelledView } from '@/components/comandas/ComandasCancelledView'
import { RestaurantBranchesSettings } from './restaurant/RestaurantBranchesSettings'
import { RestaurantCompanySettings } from './restaurant/RestaurantCompanySettings'
import { RestaurantOperationSettings } from './restaurant/RestaurantOperationSettings'
import { RestaurantRolesSettings } from './restaurant/RestaurantRolesSettings'
import { RestaurantReceiptWalletSettings } from './restaurant/RestaurantReceiptWalletSettings'
import { RestaurantSaleNoteSettings } from './restaurant/RestaurantSaleNoteSettings'
import { RestaurantSeriesSettings } from './restaurant/RestaurantSeriesSettings'
import { RestaurantTaxSettings } from './restaurant/RestaurantTaxSettings'

type RestTab = 'operacion' | 'roles' | 'empresa' | 'impuestos' | 'sucursales' | 'series' | 'comprobantes' | 'anuladas'

const TABS: { id: RestTab; label: string }[] = [
  { id: 'operacion', label: 'Operación' },
  { id: 'roles', label: 'Roles' },
  { id: 'empresa', label: 'Empresa' },
  { id: 'comprobantes', label: 'Comprobantes' },
  { id: 'impuestos', label: 'Impuestos' },
  { id: 'sucursales', label: 'Sucursales' },
  { id: 'series', label: 'Series' },
  { id: 'anuladas', label: 'Comandas anuladas' },
]

export function RestaurantSettingsTab() {
  const location = useLocation()
  const navTab = (location.state as { restaurantSettingsTab?: RestTab } | null)?.restaurantSettingsTab
  const [tab, setTab] = useState<RestTab>(navTab ?? 'operacion')

  useEffect(() => {
    if (navTab) setTab(navTab)
  }, [navTab])

  return (
    <div className="space-y-4">
      <div className="flex gap-1.5 sm:gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-thin">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`shrink-0 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap ${
              tab === t.id
                ? 'bg-rest-600 text-white'
                : 'bg-white border border-stone-200 text-stone-700 hover:bg-stone-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'operacion' && <RestaurantOperationSettings />}
      {tab === 'roles' && <RestaurantRolesSettings />}
      {tab === 'empresa' && <RestaurantCompanySettings />}
      {tab === 'impuestos' && <RestaurantTaxSettings />}
      {tab === 'sucursales' && <RestaurantBranchesSettings />}
      {tab === 'series' && <RestaurantSeriesSettings />}
      {tab === 'comprobantes' && (
        <div className="space-y-5">
          <RestaurantReceiptWalletSettings />
          <RestaurantSaleNoteSettings />
        </div>
      )}
      {tab === 'anuladas' && <ComandasCancelledView />}
    </div>
  )
}
