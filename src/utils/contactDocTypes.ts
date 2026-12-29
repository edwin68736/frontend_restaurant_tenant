/** Tipos de documento de identidad (códigos SUNAT) para contactos / clientes. */
export const CONTACT_DOC_TYPES = [
  { code: '0', label: 'Sin RUC' },
  { code: '1', label: 'DNI' },
  { code: '6', label: 'RUC' },
  { code: '4', label: 'Carnet extranjería' },
  { code: '7', label: 'Pasaporte' },
] as const

export function toContactDocCode(v: string): string {
  const s = (v || '').trim().toLowerCase()
  if (s === 'dni' || s === '1') return '1'
  if (s === 'ruc' || s === '6') return '6'
  if (s === '0' || s === 'sin ruc') return '0'
  if (s === '4') return '4'
  if (s === '7') return '7'
  return v || '6'
}

export function contactDocSelectOptions() {
  return CONTACT_DOC_TYPES.map((d) => ({ value: d.code, label: d.label }))
}

export function contactDocLabel(code: string): string {
  return CONTACT_DOC_TYPES.find((d) => d.code === toContactDocCode(code))?.label ?? code
}

export function contactDocSupportsConsulta(code: string): boolean {
  const c = toContactDocCode(code)
  return c === '1' || c === '6'
}

export function contactDocConsultMinLength(code: string): number {
  const c = toContactDocCode(code)
  if (c === '6') return 11
  if (c === '1') return 8
  return 0
}

export function contactDocNumberPlaceholder(code: string): string {
  const c = toContactDocCode(code)
  if (c === '6') return 'RUC 11 dígitos'
  if (c === '1') return 'DNI 8 dígitos'
  if (c === '0') return 'Sin documento'
  if (c === '4') return 'N° carnet'
  if (c === '7') return 'N° pasaporte'
  return 'Número de documento'
}

/** Normaliza el número según el tipo (solo dígitos en DNI/RUC). */
export function sanitizeContactDocNumber(code: string, raw: string): string {
  const c = toContactDocCode(code)
  if (c === '6') return raw.replace(/\D/g, '').slice(0, 11)
  if (c === '1') return raw.replace(/\D/g, '').slice(0, 8)
  return raw.trim().slice(0, 20)
}

/**
 * Etiqueta corta del documento del cliente para impresos. `null` si no hay una propia (sin RUC, cédula
 * diplomática, etc.): cada formato pone su texto genérico, nunca el código SUNAT suelto.
 */
export function printDocLabel(docType: string): string | null {
  const t = String(docType ?? '').trim().toUpperCase()
  if (t === '6' || t === 'RUC') return 'RUC'
  if (t === '1' || t === 'DNI') return 'DNI'
  // 11 y el texto libre "Carnet de extranjería" son datos antiguos.
  if (t === '4' || t === '11' || t === 'CE' || t === 'C.E.' || t.startsWith('CARNET')) return 'C.E.'
  if (t === '7' || t === 'PASAPORTE') return 'Pasaporte'
  return null
}
