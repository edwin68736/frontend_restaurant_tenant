import { describe, expect, it } from 'vitest'

import { formatMoney, formatMoneyTicket, formatSoles } from './format'
import { formatCount, formatNumber, formatQty } from './formatNumber'
import { formatAmountDisplay, formatAmountInput, parseMoneyInput } from './money'

describe('formatNumber', () => {
  it('usa coma para los miles y punto para los decimales', () => {
    expect(formatNumber(1234567.89)).toBe('1,234,567.89')
    expect(formatNumber(1000)).toBe('1,000.00')
    expect(formatNumber(999.999)).toBe('1,000.00')
    expect(formatNumber('12500.5')).toBe('12,500.50')
  })

  it('negativos sin "-0.00" y no numéricos como cero', () => {
    expect(formatNumber(-1234.5)).toBe('-1,234.50')
    expect(formatNumber(-0.001)).toBe('0.00')
    expect(formatNumber(undefined)).toBe('0.00')
    expect(formatNumber('abc')).toBe('0.00')
  })

  it('cantidades y conteos', () => {
    expect(formatQty(5)).toBe('5')
    expect(formatQty(1250.5)).toBe('1,250.5')
    expect(formatQty(1.23456, 3)).toBe('1.235')
    expect(formatCount(12500)).toBe('12,500')
  })

  it('montos', () => {
    expect(formatMoney(1234.5)).toBe('S/ 1,234.50')
    expect(formatMoneyTicket(1234.5)).toBe('S/1,234.50')
    expect(formatSoles(1234.5)).toBe('S/ 1,234.50')
    expect(formatAmountDisplay(1234.567)).toBe('1,234.57')
  })

  it('el texto de los inputs no lleva comas y vuelve a leerse igual', () => {
    expect(formatAmountInput(1234.5)).toBe('1234.50')
    expect(parseMoneyInput(formatAmountInput(1234.5))).toBe(1234.5)
  })
})
