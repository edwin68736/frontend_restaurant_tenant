import type { RestaurantRole } from '@/services/restaurant.service'
import { EMPLOYEE_TYPE_LABELS } from '@/utils/restaurantPermissions'

type Props = {
  roles: RestaurantRole[]
  value: number
  onChange: (id: number) => void
  disabled?: boolean
  /** Texto de la opción «sin rol» (solo en edición: quitar el acceso a Tukichef). */
  noneLabel?: string
}

/** Selector único de Rol de Tukichef: la estación de PIN y los permisos salen del rol elegido. */
export function RestaurantRoleSelect({ roles, value, onChange, disabled, noneLabel }: Props) {
  const system = roles.filter((r) => r.is_system)
  const custom = roles.filter((r) => !r.is_system)
  const selected = roles.find((r) => r.id === value)
  return (
    <div>
      <select
        className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm disabled:bg-stone-100 disabled:text-stone-500"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {noneLabel && <option value={0}>{noneLabel}</option>}
        <optgroup label="Roles del sistema">
          {system.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
              {r.modified ? ' (modificado)' : ''}
            </option>
          ))}
        </optgroup>
        {custom.length > 0 && (
          <optgroup label="Roles propios">
            {custom.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {selected && (
        <p className="text-[11px] text-stone-500 mt-1">
          {selected.description ? `${selected.description}. ` : ''}
          Entra por la estación de {EMPLOYEE_TYPE_LABELS[selected.base_type] ?? selected.base_type} · {selected.permissions.length} permisos.
          Se editan en Ajustes → Roles.
        </p>
      )}
    </div>
  )
}
