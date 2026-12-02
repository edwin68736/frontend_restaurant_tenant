import { useEffect, useMemo, useRef, useState } from 'react'
import { clsx } from 'clsx'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { PortalModal } from '@/components/ui/PortalModal'
import { MODAL_FOOTER_SAFE } from '@/utils/safeAreaClasses'
import {
  getProductImageUrl,
  productsService,
  type ComboGroup,
  type ModifierGroup,
  type Product,
  type ProductPresentation,
} from '@/services/products.service'
import { inventoryService } from '@/services/inventory.service'
import { useBranch } from '@/contexts/BranchContext'
import {
  calcComboUnitPrice,
  componentsToSelections,
  defaultComboPicks,
  skipSoldOutPicks,
  productIsCombo,
  resolveComboComponents,
  validateComboPicks,
  type ComboPicks,
} from '@/utils/comboCart'
import { formatSoles } from '@/utils/format'
import { formatAmountDisplay } from '@/utils/money'
import type { CatalogCartLine, PosCartLine } from '@/utils/posCart'
import {
  comboOptionState,
  maxLineQuantity,
  presentationState,
  type AvailabilityMap,
} from '@/utils/availability'
import { createCatalogCartLine } from '@/utils/posCart'
import type { CartModifierEntry } from '@/types/productModifiers'
import {
  calcUnitPriceWithModifiers,
  formatModifierSummary,
  getModifierSetupIssue,
  getProductExtraGroups,
  hasConfigurableModifierUI,
  productNeedsConfiguration,
  selectionFromProductPresentation,
  toggleExtraSelection,
  validateModifierSelection,
} from '@/utils/productModifiers'
import type { Availability } from '@/services/recipes.service'
import { presentationPortions } from '@/utils/recipeStock'

type Props = {
  product: Product | null
  onClose: () => void
  onConfirm: (line: CatalogCartLine) => void
  /** Platos que descuentan insumos: su presentación muestra porciones y no se bloquea por stock propio. */
  recipeStock?: Availability | null
  /** Disponibilidad y carrito: presentaciones y opciones sin stock quedan deshabilitadas. */
  availability: AvailabilityMap
  cart: PosCartLine[]
  /** Consulta la disponibilidad del producto y de los componentes del combo. */
  onLoadAvailability: (productIds: number[]) => void
}

export function ProductConfigureModal({
  product,
  onClose,
  onConfirm,
  recipeStock = null,
  availability,
  cart,
  onLoadAvailability,
}: Props) {
  const [loading, setLoading] = useState(false)
  const [optionsLoaded, setOptionsLoaded] = useState(false)
  const [modifierGroupIds, setModifierGroupIds] = useState<number[]>([])
  const [presentations, setPresentations] = useState<ProductPresentation[]>([])
  const [allGroups, setAllGroups] = useState<ModifierGroup[]>([])
  const [selected, setSelected] = useState<CartModifierEntry[]>([])
  const [comboGroups, setComboGroups] = useState<ComboGroup[]>([])
  const [comboPicks, setComboPicks] = useState<ComboPicks>({})
  const [kitchenNote, setKitchenNote] = useState('')
  // Stock disponible por presentación en la sucursal activa (id de presentación → cantidad).
  // Solo se llena para productos con control de stock; vacío = sin dato (no se bloquea nada).
  const [presentationStock, setPresentationStock] = useState<Record<number, number>>({})
  const { activeBranch } = useBranch()
  const activeBranchId = activeBranch?.id
  const degradedRef = useRef(false)
  const loadGenRef = useRef(0)
  const loadedProductIdRef = useRef<number | null>(null)
  const comboTouchedRef = useRef(false)
  const onConfirmRef = useRef(onConfirm)
  const onCloseRef = useRef(onClose)
  onConfirmRef.current = onConfirm
  onCloseRef.current = onClose

  const productId = product?.id ?? null
  // También cuenta el primer fotograma tras abrir, antes de que el efecto active `loading`.
  const isLoading = loading || (productId != null && !optionsLoaded)

  useEffect(() => {
    degradedRef.current = false
    loadedProductIdRef.current = null
    if (!productId) {
      setOptionsLoaded(false)
      setModifierGroupIds([])
      setPresentations([])
      setPresentationStock({})
      setAllGroups([])
      setSelected([])
      setComboGroups([])
      setComboPicks({})
      setKitchenNote('')
      return
    }
    const gen = ++loadGenRef.current
    comboTouchedRef.current = false
    setOptionsLoaded(false)
    setLoading(true)
    setModifierGroupIds([])
    setPresentations([])
    setPresentationStock({})
    setAllGroups([])
    setSelected([])
    setComboGroups([])
    setComboPicks({})
    setKitchenNote('')
    productsService
      .getConfigure(productId)
      .then((detail) => {
        if (loadGenRef.current !== gen) return
        const ids = detail.modifier_group_ids ?? []
        const pres = (detail.presentations ?? []).filter((p) => p.name.trim())
        const combos = detail.combo_groups ?? []
        loadedProductIdRef.current = productId
        setModifierGroupIds(ids)
        setPresentations(pres)
        setAllGroups(detail.modifier_groups ?? [])
        setComboGroups(combos)
        setComboPicks(defaultComboPicks(combos))
        onLoadAvailability([productId, ...combos.flatMap((g) => g.items.map((i) => i.product_id))])
        const auto: CartModifierEntry[] = []
        if (pres.length === 1) {
          auto.push(selectionFromProductPresentation(pres[0]))
        }
        setSelected(auto)
        // Stock por presentación (la tarjeta del POS solo muestra el total sumado, que no dice
        // si la presentación elegida alcanza). Si falla la consulta no se bloquea nada: el
        // backend valida igual al pedir y al cobrar.
        if (product?.manage_stock && pres.length > 0) {
          inventoryService
            .getStock(productId, activeBranchId)
            .then((rows) => {
              if (loadGenRef.current !== gen) return
              const map: Record<number, number> = {}
              for (const r of rows) {
                if (r.presentation_id) map[r.presentation_id] = (map[r.presentation_id] ?? 0) + Number(r.quantity || 0)
              }
              setPresentationStock(map)
            })
            .catch(() => {})
        }
      })
      .catch(() => {
        if (loadGenRef.current === gen) toast.error('No se pudieron cargar las opciones del producto')
      })
      .finally(() => {
        if (loadGenRef.current !== gen) return
        setLoading(false)
        setOptionsLoaded(true)
      })
  // activeBranchId/manage_stock se leen al abrir el producto; incluirlos reiniciaría la carga.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId])

  const extraGroups = useMemo(() => {
    if (!product) return []
    return getProductExtraGroups(modifierGroupIds, allGroups, product)
  }, [product, modifierGroupIds, allGroups])

  const productWithPres = useMemo((): Product | null => {
    if (!product) return null
    return { ...product, presentations }
  }, [product, presentations])

  const isCombo = !!product && productIsCombo(product)
  const comboComponents = useMemo(
    () => (isCombo ? resolveComboComponents(comboGroups, comboPicks) : []),
    [isCombo, comboGroups, comboPicks],
  )

  // La disponibilidad llega después de abrir: la preselección no puede quedarse en una opción agotada.
  useEffect(() => {
    if (comboTouchedRef.current || comboGroups.length === 0) return
    setComboPicks((prev) =>
      skipSoldOutPicks(comboGroups, prev, (id, quantity) => comboOptionState(availability, cart, id, quantity).soldOut),
    )
  }, [availability, cart, comboGroups])

  useEffect(() => {
    if (!productWithPres || productId == null || loadedProductIdRef.current !== productId) return
    if (!optionsLoaded || loading || degradedRef.current) return
    if (!productNeedsConfiguration(productWithPres)) return
    // Un combo con grupos siempre tiene UI que mostrar, aunque no tenga extras ni presentaciones.
    if (isCombo && comboGroups.length > 0) return
    if (hasConfigurableModifierUI(productWithPres, modifierGroupIds, allGroups, presentations)) return
    degradedRef.current = true
    const issue =
      isCombo && comboGroups.length === 0
        ? 'El combo no tiene grupos configurados. Revísalo en Productos → Combos.'
        : getModifierSetupIssue(productWithPres, modifierGroupIds, allGroups, presentations)
    toast.warning(issue ?? 'Configuración incompleta; se agrega con precio base.', { duration: 6000 })
    onConfirmRef.current(createCatalogCartLine(productWithPres, { quantity: 1, notes: '' }))
    onCloseRef.current()
  }, [
    productWithPres,
    productId,
    optionsLoaded,
    loading,
    modifierGroupIds,
    allGroups,
    presentations,
    isCombo,
    comboGroups,
  ])

  const basePrice = product ? Number(product.sale_price) || 0 : 0
  const unitPrice = isCombo
    ? calcComboUnitPrice(basePrice, comboComponents)
    : calcUnitPriceWithModifiers(basePrice, selected)

  const selectedPresentation = selected.find((m) => m.type === 'variant')
  const displayBaseLabel = selectedPresentation ? 'Precio de la presentación' : 'Precio base del producto'
  const displayBaseAmount = selectedPresentation
    ? Number(selectedPresentation.extra_price) || basePrice
    : basePrice

  const priceBreakdown = useMemo(() => {
    const lines: { label: string; amount: number; sign: 'none' | 'plus' }[] = []

    if (isCombo) {
      lines.push({ label: 'Precio del combo', amount: basePrice, sign: 'none' })
      for (const c of comboComponents) {
        const extra = (Number(c.extra_price) || 0) * (Number(c.quantity) || 0)
        if (extra !== 0) lines.push({ label: c.product_name, amount: extra, sign: 'plus' })
      }
      return lines
    }

    const presentation = selected.find((m) => m.type === 'variant')
    const extras = selected.filter((m) => m.type === 'modifier')

    if (!presentation) {
      lines.push({ label: 'Precio base', amount: basePrice, sign: 'none' })
    } else {
      const p = Number(presentation.extra_price) || 0
      lines.push({
        label: presentation.option_name || 'Presentación',
        amount: p > 0 ? p : basePrice,
        sign: 'none',
      })
    }
    for (const m of extras) {
      const amt = Number(m.extra_price) || 0
      if (amt !== 0) lines.push({ label: m.option_name, amount: amt, sign: 'plus' })
    }
    return lines
  }, [basePrice, selected, isCombo, comboComponents])

  const handleConfirm = () => {
    if (!productWithPres || productId == null || loadedProductIdRef.current !== productId) return
    if (isCombo) {
      const comboErr = validateComboPicks(comboGroups, comboPicks)
      if (comboErr) {
        toast.error(comboErr)
        return
      }
    }
    const err = validateModifierSelection(presentations, extraGroups, selected, productWithPres)
    if (err) {
      toast.error(err)
      return
    }
    const chosen = selected.find((m) => m.type === 'variant')
    const byRecipe =
      !!chosen && !!product && presentationPortions(recipeStock, product.id, Number(chosen.option_id)) !== undefined
    const chosenState =
      chosen && product ? presentationState(availability, cart, product.id, Number(chosen.option_id)) : null
    if (chosen && (chosenState ? chosenState.soldOut : !byRecipe)) {
      const stock = presentationStock[Number(chosen.option_id)]
      if (chosenState || (stock !== undefined && stock <= 0)) {
        toast.error(`«${chosen.option_name}» está agotada en esta sucursal`)
        return
      }
    }
    // Tope guardado en la línea solo si no hay disponibilidad del servidor (que ya lo cubre).
    const chosenStock =
      chosen && !byRecipe && !availability[productId] ? presentationStock[Number(chosen.option_id)] : undefined
    const line = createCatalogCartLine(productWithPres, {
      quantity: 1,
      notes: kitchenNote,
      modifiers: selected,
      base_price: basePrice,
      ...(chosenStock !== undefined ? { stock_limit: chosenStock } : {}),
      ...(isCombo
        ? {
            combo: {
              selections: componentsToSelections(comboGroups, comboComponents),
              components: comboComponents,
            },
          }
        : {}),
    })
    const limit = maxLineQuantity(availability, cart, line)
    if (limit.max !== null && limit.max <= 0) {
      toast.error(`No hay stock suficiente de «${limit.name}»`)
      return
    }
    degradedRef.current = true
    onConfirmRef.current(line)
    onCloseRef.current()
  }

  if (!product) return null

  const imgUrl = getProductImageUrl(product.image_url)
  const activePresentations = presentations.filter((p) => p.name.trim())

  return (
    <PortalModal open onClose={onClose} className="max-w-lg">
      <div className="bg-white rounded-2xl shadow-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-stone-200 shrink-0">
          <h3 className="font-bold text-stone-900 text-lg leading-tight">{product.name}</h3>
          {product.description?.trim() ? (
            <p className="text-xs text-stone-500 mt-1 line-clamp-2">{product.description}</p>
          ) : null}
        </div>

        <div className="p-4 overflow-y-auto flex-1 min-h-0 space-y-4">
          <div className="flex gap-3 items-start">
            {imgUrl ? (
              <img
                src={imgUrl}
                alt=""
                className="w-20 h-20 rounded-xl object-cover border border-stone-200 shrink-0"
              />
            ) : (
              <div className="w-20 h-20 rounded-xl bg-stone-100 border border-stone-200 shrink-0" />
            )}
            <div>
              <p className="text-sm text-stone-600">{displayBaseLabel}</p>
              <p className="text-xl font-bold text-rest-600 tabular-nums">{formatSoles(displayBaseAmount)}</p>
            </div>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-8 h-8 animate-spin text-rest-600" />
            </div>
          ) : (
            <>
              {isCombo &&
                comboGroups.map((g) => {
                  const groupId = g.id ?? 0
                  const chosen = comboPicks[groupId] ?? []
                  const isFixed = g.selection_type === 'fixed'
                  const isSingle = g.selection_type === 'single'
                  const hint = isFixed
                    ? 'Incluido en el combo.'
                    : isSingle
                      ? 'Elige una opción.'
                      : g.max_select > 0
                        ? `Elige ${g.min_select > 0 ? `de ${g.min_select} a ` : 'hasta '}${g.max_select}.`
                        : 'Elige las que quieras.'
                  return (
                    <div
                      key={groupId}
                      className="rounded-xl border-2 border-amber-200 bg-amber-50/60 p-3 space-y-3"
                    >
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-amber-800">
                          {g.name}
                        </p>
                        <p className="text-[11px] text-amber-700/90 mt-0.5">{hint}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {g.items.map((item) => {
                          const picked = chosen.some((c) => c.product_id === item.product_id)
                          const extra = Number(item.extra_price) || 0
                          const pick = chosen.find((c) => c.product_id === item.product_id)
                          const state = comboOptionState(availability, cart, item.product_id, item.default_quantity || 1)
                          // Una opción ya marcada se puede desmarcar aunque se haya agotado.
                          const blocked = state.soldOut && !picked
                          return (
                            <button
                              key={item.product_id}
                              type="button"
                              disabled={isFixed || blocked}
                              title={state.soldOut ? state.heldBy : undefined}
                              onClick={() => {
                                if (isFixed) return
                                comboTouchedRef.current = true
                                setComboPicks((prev) => {
                                  const qty = item.default_quantity || 1
                                  if (isSingle) {
                                    return { ...prev, [groupId]: [{ product_id: item.product_id, quantity: qty }] }
                                  }
                                  const current = prev[groupId] ?? []
                                  const next = picked
                                    ? current.filter((c) => c.product_id !== item.product_id)
                                    : [...current, { product_id: item.product_id, quantity: qty }]
                                  return { ...prev, [groupId]: next }
                                })
                              }}
                              className={clsx(
                                'px-3 py-2 rounded-lg border-2 text-sm font-medium transition text-left',
                                blocked
                                  ? 'border-stone-200 bg-stone-100 text-stone-400 cursor-not-allowed'
                                  : isFixed
                                    ? 'border-amber-300 bg-white text-stone-700 cursor-default'
                                    : picked
                                      ? 'border-amber-500 bg-amber-500 text-white'
                                      : 'border-stone-200 bg-white text-stone-700 hover:border-amber-300',
                              )}
                            >
                              <span>
                                {item.default_quantity > 1 ? `${item.default_quantity} x ` : ''}
                                {item.product_name ?? `Producto ${item.product_id}`}
                              </span>
                              {extra > 0 ? (
                                <span className={clsx('ml-1 text-xs', picked && !isFixed ? 'text-amber-50' : 'text-stone-500')}>
                                  +{formatAmountDisplay(extra)}
                                </span>
                              ) : null}
                              {g.allow_quantity && pick && pick.quantity > 1 ? (
                                <span className="ml-1 text-xs opacity-80">({pick.quantity})</span>
                              ) : null}
                              {state.soldOut ? (
                                <span className="block text-[10px] font-semibold text-red-500">Agotado</span>
                              ) : null}
                            </button>
                          )
                        })}
                      </div>
                      {g.allow_quantity && !isFixed && chosen.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-amber-200/70">
                          {chosen.map((c) => {
                            const item = g.items.find((it) => it.product_id === c.product_id)
                            if (!item) return null
                            const { remaining } = comboOptionState(availability, cart, c.product_id, c.quantity)
                            const max = Math.min(
                              item.max_quantity > 0 ? item.max_quantity : 99,
                              remaining === null ? 99 : Math.max(1, Math.floor(remaining)),
                            )
                            return (
                              <div key={c.product_id} className="flex items-center justify-between gap-2">
                                <span className="text-xs text-stone-700 truncate">{item.product_name}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    className="w-7 h-7 rounded-md border border-stone-300 bg-white text-stone-700 disabled:opacity-40"
                                    disabled={c.quantity <= 1}
                                    onClick={() =>
                                      setComboPicks((prev) => ({
                                        ...prev,
                                        [groupId]: (prev[groupId] ?? []).map((x) =>
                                          x.product_id === c.product_id
                                            ? { ...x, quantity: Math.max(1, x.quantity - 1) }
                                            : x,
                                        ),
                                      }))
                                    }
                                  >
                                    −
                                  </button>
                                  <span className="w-6 text-center text-sm font-semibold text-stone-800">
                                    {c.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    className="w-7 h-7 rounded-md border border-stone-300 bg-white text-stone-700 disabled:opacity-40"
                                    disabled={c.quantity >= max}
                                    onClick={() =>
                                      setComboPicks((prev) => ({
                                        ...prev,
                                        [groupId]: (prev[groupId] ?? []).map((x) =>
                                          x.product_id === c.product_id
                                            ? { ...x, quantity: Math.min(max, x.quantity + 1) }
                                            : x,
                                        ),
                                      }))
                                    }
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}

              {activePresentations.length > 0 && (
                <div className="rounded-xl border-2 border-sky-200 bg-sky-50/60 p-3 space-y-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-sky-800">
                      Presentación del producto
                    </p>
                    <p className="text-[11px] text-sky-700/90 mt-0.5">
                      Elige una. Su precio reemplaza el precio base (no se suma).
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activePresentations.map((pres) => {
                      const active = selected.some(
                        (s) =>
                          s.type === 'variant' &&
                          (pres.id ? s.option_id === pres.id : s.option_name === pres.name.trim()),
                      )
                      const salePrice = Number(pres.sale_price) || 0
                      const portions =
                        pres.id && product ? presentationPortions(recipeStock, product.id, pres.id) : undefined
                      const state =
                        pres.id && product ? presentationState(availability, cart, product.id, pres.id) : null
                      // La cifra de stock solo la ve quien ya podía (presentationStock se llena con ese permiso).
                      const ownStock = pres.id ? presentationStock[pres.id] : undefined
                      let stock = portions === undefined ? ownStock : undefined
                      let shownPortions = portions
                      if (state && state.remaining !== null) {
                        if (state.recipe) {
                          shownPortions = Math.floor(state.remaining)
                          stock = undefined
                        } else {
                          stock = ownStock === undefined ? undefined : state.remaining
                          shownPortions = undefined
                        }
                      }
                      const soldOut = state ? state.soldOut : stock !== undefined && stock <= 0
                      return (
                        <button
                          key={pres.id ?? pres.name}
                          type="button"
                          disabled={soldOut}
                          title={soldOut ? state?.heldBy : undefined}
                          onClick={() =>
                            setSelected((prev) => [
                              ...prev.filter((s) => s.type !== 'variant'),
                              selectionFromProductPresentation(pres),
                            ])
                          }
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                            soldOut
                              ? 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed'
                              : active
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'bg-white text-stone-800 border-sky-200 hover:border-sky-400'
                          }`}
                        >
                          {pres.name}
                          {salePrice > 0 ? (
                            <span className="block text-[11px] font-normal opacity-90 tabular-nums">
                              S/ {formatAmountDisplay(salePrice)}
                            </span>
                          ) : null}
                          {shownPortions != null && !soldOut ? (
                            <span
                              className={`block text-[10px] font-semibold tabular-nums ${
                                shownPortions === 0 ? 'text-red-500' : active ? 'text-sky-100' : 'text-stone-500'
                              }`}
                            >
                              Porciones: {shownPortions}
                            </span>
                          ) : null}
                          {soldOut || stock !== undefined ? (
                            <span
                              className={`block text-[10px] font-semibold tabular-nums ${
                                soldOut ? 'text-red-500' : active ? 'text-sky-100' : 'text-stone-500'
                              }`}
                            >
                              {soldOut ? 'Agotado' : `Stock: ${formatAmountDisplay(stock ?? 0).replace(/\.00$/, '')}`}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {extraGroups.length > 0 && (
                <div className="rounded-xl border-2 border-amber-200 bg-amber-50/50 p-3 space-y-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-amber-900">
                      Extras y adicionales
                    </p>
                    <p className="text-[11px] text-amber-800/90 mt-0.5">Se suman al precio elegido.</p>
                  </div>
                  {extraGroups.map((g) => (
                    <section key={g.id}>
                      <p className="text-xs font-semibold text-stone-800 mb-2">
                        {g.name}
                        {g.required ? <span className="text-red-600"> *</span> : null}
                        {g.multi_select ? (
                          <span className="text-stone-500 font-normal"> (varios)</span>
                        ) : null}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(g.options ?? []).map((opt) => {
                          const active = selected.some(
                            (s) => s.type === 'modifier' && s.option_id === opt.id,
                          )
                          const extra = Number(opt.extra_price) || 0
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setSelected((prev) => toggleExtraSelection(prev, g, opt.id))
                              }
                              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium border transition-colors ${
                                active
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-white text-stone-800 border-amber-200 hover:border-amber-400'
                              }`}
                            >
                              {active ? '✓ ' : ''}
                              {opt.name}
                              {extra > 0 ? ` (+S/ ${formatAmountDisplay(extra)})` : ''}
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}

              <section>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  Nota para cocina (opcional)
                </label>
                <textarea
                  value={kitchenNote}
                  onChange={(e) => setKitchenNote(e.target.value)}
                  placeholder="Ej: sin cebolla, poco ají…"
                  maxLength={500}
                  rows={2}
                  className="w-full border border-stone-200 rounded-xl px-3 py-2.5 text-sm min-h-[52px]"
                />
              </section>

              <section className="rounded-xl bg-stone-50 border border-stone-200 p-3 space-y-1">
                <p className="text-xs font-semibold text-stone-600 mb-1">Resumen de precio</p>
                {priceBreakdown.map((row) => (
                  <div key={row.label} className="flex justify-between text-sm text-stone-700">
                    <span>{row.sign === 'plus' ? `+ ${row.label}` : row.label}</span>
                    <span className="tabular-nums">
                      {row.sign === 'plus' ? '+' : ''}
                      {formatSoles(row.amount)}
                    </span>
                  </div>
                ))}
                {selected.length > 0 && (
                  <p className="text-[11px] text-stone-500 pt-1">{formatModifierSummary(selected)}</p>
                )}
                <div className="flex justify-between font-bold text-stone-900 pt-2 border-t border-stone-200 text-base">
                  <span>Total unitario</span>
                  <span className="text-rest-600 tabular-nums">{formatSoles(unitPrice)}</span>
                </div>
              </section>
            </>
          )}
        </div>

        <div className={clsx('p-4 border-t border-stone-200 flex gap-2 shrink-0', MODAL_FOOTER_SAFE)}>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[48px] py-2.5 border border-stone-200 rounded-xl text-sm font-semibold text-stone-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isLoading}
            className="flex-1 min-h-[48px] py-2.5 bg-rest-600 text-white rounded-xl text-sm font-semibold hover:bg-rest-700 disabled:opacity-50"
          >
            Agregar al pedido
          </button>
        </div>
      </div>
    </PortalModal>
  )
}
