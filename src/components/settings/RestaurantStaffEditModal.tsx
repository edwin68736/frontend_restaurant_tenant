import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { toast } from 'sonner'
import { restaurantService, type RestaurantStaffManagementRow } from '@/services/restaurant.service'
import { REST_PAGE_MODAL_Z } from '@/utils/restaurantUiLayers'
import { FIXED_OVERLAY_SAFE } from '@/utils/safeAreaClasses'
import { StaffBranchMultiSelect } from './StaffBranchMultiSelect'
import { systemRoleForType, useRestaurantRoles } from '@/hooks/useRestaurantRoles'
import { RestaurantRoleSelect } from './RestaurantRoleSelect'

type Props = {
  row: RestaurantStaffManagementRow | null
  onClose: () => void
  onSaved: () => void
}

export function RestaurantStaffEditModal({ row, onClose, onSaved }: Props) {
  const [pin, setPin] = useState('')
  const [clearPin, setClearPin] = useState(false)
  const [branchIds, setBranchIds] = useState<number[]>([])
  const [saving, setSaving] = useState(false)
  const { roles, loaded: rolesLoaded, failed: rolesFailed } = useRestaurantRoles()
  // 0 = sin acceso a Tukichef.
  const [roleId, setRoleId] = useState(0)

  useEffect(() => {
    if (!row || !rolesLoaded) return
    setPin('')
    setClearPin(false)
    // Filas antiguas sin rol: se muestra el rol de sistema de su tipo.
    setRoleId(row.role_id ?? (row.employee_type ? systemRoleForType(roles, row.employee_type)?.id ?? 0 : 0))
    setBranchIds(row.branch_ids?.length ? [...row.branch_ids] : [])
  }, [row, rolesLoaded, roles])

  if (!row) return null

  const hasPinCurrently = row.has_pin
  const roleLocked = row.role_edit_locked === true
  // El tipo (estación de PIN) sale del rol elegido; el rol del usuario principal no se cambia.
  const selectedRole = roles.find((r) => r.id === roleId)
  const activeEmployeeType = roleLocked ? (row.employee_type ?? 'admin') : selectedRole?.base_type ?? ''

  const handleSave = async () => {
    const pinDigits = pin.replace(/\D/g, '')
    const effectiveEmployeeType = activeEmployeeType
    if (effectiveEmployeeType && !clearPin && pinDigits && (pinDigits.length < 4 || pinDigits.length > 6)) {
      toast.error('PIN de acceso: 4 a 6 dígitos')
      return
    }
    if (effectiveEmployeeType && branchIds.length === 0) {
      toast.error('Seleccione al menos una sucursal')
      return
    }
    setSaving(true)
    try {
      await restaurantService.setUserStaff(row.user_id, {
        employee_type: effectiveEmployeeType,
        ...(pinDigits ? { pin: pinDigits } : {}),
        ...(clearPin ? { clear_pin: true } : {}),
        ...(effectiveEmployeeType && branchIds.length > 0 ? { branch_ids: branchIds } : {}),
        ...(effectiveEmployeeType && !roleLocked && roleId > 0 ? { role_id: roleId } : {}),
      })
      toast.success(effectiveEmployeeType ? 'Perfil guardado' : 'Acceso al restaurante quitado')
      onSaved()
      onClose()
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error
      const isDup =
        msg?.toLowerCase().includes('pin ya está asignado') || msg?.toLowerCase().includes('pin duplicado')
      toast.error(isDup ? 'Ese PIN ya lo usa otro usuario. Elija otro PIN.' : msg ?? 'Error al guardar')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={`fixed inset-0 ${REST_PAGE_MODAL_Z} flex items-center justify-center bg-black/50 ${FIXED_OVERLAY_SAFE}`}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="p-4 border-b border-stone-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-stone-800">Perfil en restaurante</h3>
            <p className="text-xs text-stone-500 truncate">{row.name} · {row.email}</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-stone-100 text-stone-600">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Rol</label>
            {rolesFailed ? (
              <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
                No se pudieron cargar los roles. Cierre y vuelva a intentar.
              </p>
            ) : (
              <RestaurantRoleSelect
                roles={roles}
                value={roleId}
                onChange={setRoleId}
                disabled={roleLocked || !rolesLoaded}
                noneLabel="Sin acceso a Tukichef"
              />
            )}
            {roleLocked && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5 mt-1.5">
                El rol del usuario principal del sistema no puede modificarse. Otros administradores sí pueden cambiar su rol.
              </p>
            )}
          </div>

          {activeEmployeeType ? (
            <>
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-1">Sucursales</label>
              <StaffBranchMultiSelect value={branchIds} onChange={setBranchIds} disabled={saving} />
            </div>
            <div className="border border-stone-200 rounded-xl p-3 space-y-3 bg-stone-50/50">
              <div>
                <p className="text-xs font-medium text-stone-700">PIN de acceso (login rápido)</p>
                <p className="text-[11px] text-stone-500 mt-0.5">Único por usuario. Para entrar en terminal sin contraseña.</p>
                <p className="text-xs mt-2 text-stone-600">
                  Estado:{' '}
                  <span className={hasPinCurrently && !clearPin ? 'text-rest-700 font-medium' : ''}>
                    {clearPin ? 'Se quitará al guardar' : hasPinCurrently ? 'PIN configurado' : 'Sin PIN'}
                  </span>
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">Nuevo PIN (opcional)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  disabled={clearPin}
                  className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm font-mono bg-white disabled:bg-stone-100"
                  placeholder="4–6 dígitos"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearPin}
                  onChange={(e) => {
                    setClearPin(e.target.checked)
                    if (e.target.checked) setPin('')
                  }}
                  className="rounded border-stone-300 accent-rest-600"
                />
                Quitar PIN
              </label>
            </div>
            </>
          ) : (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              Sin rol de restaurante: este usuario no podrá usar Tukichef.
            </p>
          )}
        </div>

        <div className="p-4 border-t border-stone-200 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 border border-stone-200 rounded-xl text-sm text-stone-600"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || !rolesLoaded || rolesFailed}
            onClick={() => void handleSave()}
            className="flex-1 py-2.5 bg-rest-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  )
}
