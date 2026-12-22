import { toast } from 'sonner'
import type { Comanda, SessionDetail } from '@/services/restaurant.service'
import { restaurantService } from '@/services/restaurant.service'
import { normalizePreparationAreaKey } from '@/constants/preparationAreas'
import type { KitchenRound } from '@/utils/posOrderHelpers'
import {
  getConfiguredComandaDefaultPrinter,
  getConfiguredComandaPrinter,
  isAutoPrintEnabled,
  isComandaCancelPrintEnabled,
  isNativePrintAvailable,
  printCancelComandaAuto,
  printComandaAuto,
} from '@/services/printers.service'
import { collectCancellableComandas, sessionComandaPrintLabels } from '@/utils/posOrderHelpers'
import { formatModifierLines, parseStoredModifiers } from '@/utils/productModifiers'

export type KitchenPrintLine = {
  productName: string
  quantity: number
  notes?: string | null
  modifierLines?: string[]
  preparationArea?: string
}

/** Agrupa líneas por área de preparación para tickets separados (cocina, bar, etc.). */
export function groupLinesByPreparationArea(lines: KitchenPrintLine[]): Map<string, KitchenPrintLine[]> {
  const groups = new Map<string, KitchenPrintLine[]>()
  for (const line of lines) {
    const key = normalizePreparationAreaKey(line.preparationArea) || '__default__'
    const bucket = groups.get(key) ?? []
    bucket.push(line)
    groups.set(key, bucket)
  }
  return groups
}

export function comandasToPrintLines(comandas: Comanda[]): KitchenPrintLine[] {
  return comandas.map((c) => ({
    productName: c.product_name,
    quantity: c.quantity,
    notes: c.notes ?? null,
    modifierLines: formatModifierLines(parseStoredModifiers(c.modifiers_json)),
    preparationArea: (c as Comanda & { preparation_area?: string }).preparation_area,
  }))
}

function areaTicketLabel(baseTableName: string, areaKey: string): string {
  if (!areaKey || areaKey === '__default__') return baseTableName
  return `${baseTableName} - ${areaKey.toUpperCase()}`
}

/**
 * Imprime SOLO las líneas de la ronda indicada (nunca recalcula desde el pedido completo).
 * Cada área va a su impresora configurada; sin área o sin impresora de área → impresora por defecto.
 */
export async function printKitchenRound(params: {
  sessionDetail: SessionDetail | null
  orderCode: string
  orderNumber: number
  tableOrderId: number
  comandas: Comanda[]
  /** true = botón Reimprimir / impresión explícita (ignora «impresión automática» desactivada). */
  manual?: boolean
  silentConfigError?: boolean
  markPrinted?: boolean
  /** Sin toasts de éxito (p. ej. impresión masiva). */
  quiet?: boolean
}): Promise<boolean> {
  const { sessionDetail, orderCode, orderNumber, tableOrderId, comandas } = params
  if (comandas.length === 0) {
    toast.error('No hay ítems para imprimir en esta comanda')
    return false
  }

  if (!isNativePrintAvailable()) {
    return false
  }
  if (!params.manual && !isAutoPrintEnabled('comandas')) {
    return false
  }

  if (!getConfiguredComandaDefaultPrinter()) {
    if (!params.silentConfigError) {
      toast.error('Configura la impresora de comandas por defecto en Ajustes')
    }
    return false
  }

  const labels = sessionComandaPrintLabels(sessionDetail, orderCode)
  const lines = comandasToPrintLines(comandas)
  const groups = groupLinesByPreparationArea(lines)

  let printedCount = 0
  const errors: string[] = []

  try {
    for (const [areaKey, areaLines] of groups) {
      const prepArea = areaKey === '__default__' ? null : areaKey
      const cfg = getConfiguredComandaPrinter(prepArea)
      if (!cfg) {
        errors.push(areaKey === '__default__' ? 'sin impresora por defecto' : areaKey)
        continue
      }

      await printComandaAuto(
        {
          tableName: areaTicketLabel(labels.tableName ?? orderCode, areaKey),
          tableLabel: labels.tableLabel,
          orderNumber,
          waiterName: labels.waiterName,
          waiterLabel: labels.waiterLabel,
          items: areaLines.map((l) => ({
            productName: l.productName,
            quantity: l.quantity,
            notes: l.notes,
            modifierLines: l.modifierLines,
          })),
        },
        { preparationArea: prepArea, printerConfig: cfg },
      )
      printedCount += 1
    }

    if (printedCount === 0) {
      if (!params.silentConfigError) {
        toast.error('No se pudo imprimir: revisa impresoras de comandas en Ajustes')
      }
      return false
    }

    if (params.markPrinted !== false) {
      await restaurantService.markTableOrderPrinted(tableOrderId)
    }

    if (!params.quiet) {
      if (groups.size > 1) {
        toast.success(`Comanda #${orderNumber} enviada (${printedCount} ticket(s) por área)`)
      } else if (printedCount === 1) {
        toast.success(`Comanda #${orderNumber} enviada a impresora`)
      }
    }

    if (errors.length > 0 && !params.silentConfigError && !params.quiet) {
      toast.message(`Algunas áreas no imprimieron: ${errors.join(', ')}`)
    }

    return true
  } catch (e) {
    console.error('[kitchen print error]', e)
    toast.error(e instanceof Error ? e.message : 'No se pudo imprimir la comanda')
    return false
  }
}

/** Imprime cada ronda por separado (misma lógica que Reimprimir individual). */
export async function printAllKitchenRounds(params: {
  sessionDetail: SessionDetail | null
  orderCode: string
  rounds: KitchenRound[]
  manual?: boolean
  markPrinted?: boolean
}): Promise<boolean> {
  const rounds = params.rounds.filter((r) => r.comandas.length > 0)
  if (rounds.length === 0) {
    toast.error('No hay comandas para imprimir')
    return false
  }

  if (!isNativePrintAvailable()) return false
  if (!(params.manual ?? true) && !isAutoPrintEnabled('comandas')) return false

  if (!getConfiguredComandaDefaultPrinter()) {
    toast.error('Configura la impresora de comandas por defecto en Ajustes')
    return false
  }

  let okCount = 0
  for (const round of rounds) {
    const printed = await printKitchenRound({
      sessionDetail: params.sessionDetail,
      orderCode: params.orderCode,
      orderNumber: round.orderNumber,
      tableOrderId: round.orderId,
      comandas: round.comandas,
      manual: params.manual ?? true,
      silentConfigError: true,
      markPrinted: false,
      quiet: true,
    })
    if (printed) okCount += 1
  }

  if (okCount === 0) return false

  if (params.markPrinted !== false) {
    const orderIds = [...new Set(rounds.map((r) => r.orderId))]
    for (const orderId of orderIds) {
      await restaurantService.markTableOrderPrinted(orderId)
    }
  }

  if (okCount === rounds.length) {
    toast.success(
      okCount === 1 ? 'Comanda enviada a impresora' : `Se imprimieron ${okCount} comandas`,
    )
  } else {
    toast.message(`Se imprimieron ${okCount} de ${rounds.length} comandas`)
  }

  return true
}

/**
 * Ticket «ANULADO» al anular ítems ya enviados a cocina. Va a la MISMA impresora de área que recibió la
 * comanda original. Es silencioso y NUNCA lanza: la anulación ya se hizo en el servidor y no depende de la
 * impresora. Solo imprime si el interruptor global está activo y este dispositivo tiene impresora nativa
 * (en navegador no imprime). Las líneas nunca impresas (la cocina no las recibió) se omiten.
 */
export async function printKitchenCancellation(params: {
  /** Ítems anulados, cada uno con el número de ronda/pedido al que pertenece. */
  items: { comanda: Comanda; orderNumber: number }[]
  labels: { tableName: string | null; tableLabel?: string; waiterName: string | null; waiterLabel?: string }
  reason: string
  cancelledBy?: string | null
}): Promise<boolean> {
  try {
    if (!isNativePrintAvailable() || !isComandaCancelPrintEnabled()) return false
    // Todo ítem anulado ya fue enviado a cocina (la anulación solo existe tras el envío); la marca «impreso»
    // no sirve de filtro: se lee de datos cargados antes de imprimir y queda desactualizada.
    const sent = params.items
    if (sent.length === 0) {
      toast.info('No hay ítems para imprimir en la anulación')
      return false
    }
    if (!getConfiguredComandaDefaultPrinter()) {
      toast.info('Activa y configura la impresora de comandas para imprimir anulaciones')
      return false
    }

    const byRound = new Map<number, { comanda: Comanda; orderNumber: number }[]>()
    for (const it of sent) {
      const bucket = byRound.get(it.orderNumber) ?? []
      bucket.push(it)
      byRound.set(it.orderNumber, bucket)
    }

    let printed = 0
    let failed = 0
    for (const [orderNumber, roundItems] of byRound) {
      const groups = groupLinesByPreparationArea(comandasToPrintLines(roundItems.map((i) => i.comanda)))
      for (const [areaKey, areaLines] of groups) {
        const prepArea = areaKey === '__default__' ? null : areaKey
        const cfg = getConfiguredComandaPrinter(prepArea)
        if (!cfg) {
          failed += 1
          continue
        }
        try {
          await printCancelComandaAuto(
            {
              tableName: areaTicketLabel(params.labels.tableName ?? '', areaKey) || null,
              tableLabel: params.labels.tableLabel,
              orderNumber,
              waiterName: params.labels.waiterName,
              waiterLabel: params.labels.waiterLabel,
              reason: params.reason,
              cancelledBy: params.cancelledBy,
              items: areaLines.map((l) => ({
                productName: l.productName,
                quantity: l.quantity,
                notes: l.notes,
                modifierLines: l.modifierLines,
              })),
            },
            { printerConfig: cfg },
          )
          printed += 1
        } catch (e) {
          console.error('[cancel print error]', e)
          failed += 1
        }
      }
    }
    if (printed > 0 && failed === 0) toast.success('Ticket de anulación enviado a la impresora')
    if (failed > 0) toast.error('La anulación se registró, pero no se pudo imprimir el ticket de anulación')
    return printed > 0
  } catch (e) {
    console.error('[cancel print error]', e)
    return false
  }
}

/**
 * Anular un pedido entero borra la sesión en el servidor, así que los ítems hay que leerlos ANTES.
 * Devuelve la foto del pedido, o null si no hace falta (interruptor apagado, sin impresora nativa o
 * error de lectura): en ese caso la anulación sigue su curso normal sin ticket.
 */
export async function snapshotSessionForCancelPrint(sessionId: number): Promise<SessionDetail | null> {
  try {
    if (!isNativePrintAvailable() || !isComandaCancelPrintEnabled()) return null
    return await restaurantService.getSession(sessionId)
  } catch {
    return null
  }
}

/** Imprime el ticket «ANULADO» de todo lo que cocina había recibido de un pedido ya anulado. */
export async function printSessionCancellation(
  snapshot: SessionDetail | null,
  reason: string,
  cancelledBy?: string | null,
): Promise<boolean> {
  if (!snapshot) return false
  return printKitchenCancellation({
    items: collectCancellableComandas(snapshot),
    labels: sessionComandaPrintLabels(snapshot, snapshot.order_code ?? ''),
    reason,
    cancelledBy,
  })
}
