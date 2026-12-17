import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import {
  restaurantService,
  type RestaurantPermissionDef,
  type RestaurantRole,
} from '@/services/restaurant.service'
import { EMPLOYEE_TYPE_LABELS } from '@/utils/restaurantPermissions'
import { REST_PAGE_MODAL_Z } from '@/utils/restaurantUiLayers'
import { FIXED_OVERLAY_SAFE } from '@/utils/safeAreaClasses'

const errMsg = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback

/** Agrupa el catálogo por módulo para mostrarlo ordenado. */
function groupCatalog(catalog: RestaurantPermissionDef[]) {
  const groups = new Map<string, RestaurantPermissionDef[]>()
  for (const p of catalog) {
    const list = groups.get(p.Module) ?? []
    list.push(p)
    groups.set(p.Module, list)
  }
  return [...groups.entries()]
}

type EditorProps = {
  role: RestaurantRole | null
  catalog: RestaurantPermissionDef[]
  baseTypes: string[]
  onClose: () => void
  onSaved: () => void
}

function RoleEditor({ role, catalog, baseTypes, onClose, onSaved }: EditorProps) {
  const [name, setName] = useState(role?.name ?? '')
  const [description, setDescription] = useState(role?.description ?? '')
  const [baseType, setBaseType] = useState(role?.base_type || baseTypes[0] || 'cashier')
  const [perms, setPerms] = useState<Set<string>>(new Set(role?.permissions ?? []))
  const [saving, setSaving] = useState(false)
  const groups = useMemo(() => groupCatalog(catalog), [catalog])
  // Los roles de sistema solo cambian de permisos: nombre y estación de PIN son fijos.
  const isSystem = role?.is_system === true

  const toggle = (key: string) =>
    setPerms((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const restore = async () => {
    if (!role) return
    if (!window.confirm(`¿Restaurar «${role.name}» a sus permisos originales? Afecta a ${role.staff_count} persona(s).`)) return
    setSaving(true)
    try {
      await restaurantService.restoreRole(role.id)
      toast.success('Rol restaurado')
      onSaved()
      onClose()
    } catch (e) {
      toast.error(errMsg(e, 'No se pudo restaurar el rol'))
    } finally {
      setSaving(false)
    }
  }

  const save = async () => {
    if (!name.trim()) {
      toast.error('Nombre requerido')
      return
    }
    setSaving(true)
    try {
      const body = { name: name.trim(), description: description.trim(), base_type: baseType, permissions: [...perms] }
      if (role) await restaurantService.updateRole(role.id, body)
      else await restaurantService.createRole(body)
      toast.success(role ? 'Rol guardado' : 'Rol creado')
      onSaved()
      onClose()
    } catch (e) {
      toast.error(errMsg(e, 'No se pudo guardar el rol'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={`fixed inset-0 ${REST_PAGE_MODAL_Z} flex items-center justify-center bg-black/50 ${FIXED_OVERLAY_SAFE}`}>
      <div className="bg-white rounded-2xl w-full max-w-lg shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-stone-200 flex items-center justify-between">
          <h3 className="font-bold text-stone-800">{role ? (isSystem ? 'Permisos del rol' : 'Editar rol') : 'Nuevo rol'}</h3>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-stone-100 text-stone-600">
            <X size={18} />
          </button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">
          {isSystem && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5">
              Rol del sistema: puede ajustar sus permisos, no su nombre ni su estación. Los cambios se aplican a las{' '}
              {role?.staff_count ?? 0} persona(s) que lo tienen.
              {role?.base_type === 'admin' ? ' Debe conservar «Administrar el restaurante».' : ''}
            </p>
          )}
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Nombre *</label>
            <input
              disabled={isSystem}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Cajero sin anular"
              className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Descripción</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSystem}
              className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm disabled:bg-stone-100 disabled:text-stone-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-stone-600 mb-1">Se parece a *</label>
            <select
              value={baseType}
              onChange={(e) => setBaseType(e.target.value)}
              disabled={isSystem}
              className="w-full border border-stone-200 rounded-xl px-3 py-2 text-sm disabled:bg-stone-100 disabled:text-stone-500"
            >
              {(isSystem ? [baseType] : baseTypes).map((t) => (
                <option key={t} value={t}>
                  {EMPLOYEE_TYPE_LABELS[t] ?? t}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-stone-500 mt-1">
              Define con qué estación de PIN entra (mozo, caja, cocina o delivery). Los permisos son los que marque abajo.
            </p>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-medium text-stone-600">Permisos</p>
            {groups.map(([module, items]) => (
              <div key={module} className="border border-stone-200 rounded-xl p-2.5 space-y-1.5">
                {items.map((p) => (
                  <label key={p.Key} className="flex items-start gap-2 text-sm text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={perms.has(p.Key)}
                      onChange={() => toggle(p.Key)}
                    />
                    <span>{p.Label}</span>
                  </label>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="p-4 border-t border-stone-200 flex gap-2">
          {isSystem && role?.modified && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void restore()}
              className="inline-flex items-center gap-1 px-3 py-2.5 border border-stone-200 rounded-xl text-sm text-stone-700 disabled:opacity-50"
            >
              <RotateCcw size={14} /> Restaurar
            </button>
          )}
          <button type="button" onClick={onClose} className="flex-1 py-2.5 border border-stone-200 rounded-xl text-sm text-stone-600">
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="flex-1 py-2.5 bg-rest-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function RestaurantRolesSettings() {
  const [roles, setRoles] = useState<RestaurantRole[]>([])
  const [catalog, setCatalog] = useState<RestaurantPermissionDef[]>([])
  const [baseTypes, setBaseTypes] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<RestaurantRole | 'new' | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [r, c] = await Promise.all([restaurantService.listRoles(), restaurantService.getPermissionCatalog()])
      setRoles(r)
      setCatalog(c.data ?? [])
      setBaseTypes(c.base_types ?? [])
    } catch (e) {
      toast.error(errMsg(e, 'No se pudieron cargar los roles'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const remove = async (r: RestaurantRole) => {
    if (!window.confirm(`¿Eliminar el rol «${r.name}»?`)) return
    try {
      await restaurantService.deleteRole(r.id)
      toast.success('Rol eliminado')
      void load()
    } catch (e) {
      toast.error(errMsg(e, 'No se pudo eliminar'))
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-stone-900">Roles de Tukichef</h2>
          <p className="text-xs text-stone-600">
            Cada persona tiene un rol: define con qué estación de PIN entra y qué puede hacer. Los del sistema se pueden
            ajustar (y restaurar); cree uno propio para combinar permisos a su medida.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="shrink-0 inline-flex items-center gap-1 px-3 py-2 bg-rest-600 text-white rounded-xl text-xs sm:text-sm font-semibold"
        >
          <Plus size={14} /> Nuevo rol
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-stone-500">Cargando…</p>
      ) : (
        <div className="bg-white border border-stone-200 rounded-2xl divide-y divide-stone-100">
          {roles.map((r) => (
            <div key={r.id} className="p-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-800 truncate">
                  {r.name}
                  {r.is_system && (
                    <span className="ml-2 text-[10px] font-medium uppercase tracking-wide bg-stone-100 text-stone-600 rounded px-1.5 py-0.5">
                      Sistema
                    </span>
                  )}
                  {r.is_system && r.modified && (
                    <span className="ml-1 text-[10px] font-medium uppercase tracking-wide bg-amber-100 text-amber-800 rounded px-1.5 py-0.5">
                      Modificado
                    </span>
                  )}
                </p>
                <p className="text-xs text-stone-500">
                  {EMPLOYEE_TYPE_LABELS[r.base_type] ?? r.base_type} · {r.permissions.length} permisos · {r.staff_count}{' '}
                  {r.staff_count === 1 ? 'persona' : 'personas'}
                </p>
              </div>
              <div className="flex gap-1 shrink-0">
                <button type="button" onClick={() => setEditing(r)} className="p-2 rounded-xl hover:bg-stone-100 text-stone-600" aria-label="Editar">
                  <Pencil size={16} />
                </button>
                {!r.is_system && (
                  <button type="button" onClick={() => void remove(r)} className="p-2 rounded-xl hover:bg-red-50 text-red-600" aria-label="Eliminar">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <RoleEditor
          role={editing === 'new' ? null : editing}
          catalog={catalog}
          baseTypes={baseTypes}
          onClose={() => setEditing(null)}
          onSaved={() => void load()}
        />
      )}
    </div>
  )
}
