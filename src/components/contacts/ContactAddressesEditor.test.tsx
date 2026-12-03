import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  ContactAddressesEditor,
  MAX_CONTACT_ADDRESSES,
  buildAddressesPayload,
  draftFromAddress,
  newAddressRow,
  type AddressDraft,
} from './ContactAddressesEditor'

afterEach(cleanup)

const row = (over: Partial<AddressDraft> = {}): AddressDraft => ({ ...newAddressRow(), address: 'Jr. Dos 2', ...over })

describe('buildAddressesPayload (Tukichef)', () => {
  it('manda la principal primero y marcada, conserva países y el id de las existentes', () => {
    const out = buildAddressesPayload(
      { id: 7, label: '', address: ' Av. Uno 1 ', ubigeo: '150101', country: 'US' },
      [row({ id: 9, label: ' Almacén ', ubigeo: '150102', country: 'CO' })],
    )
    expect(out[0]).toEqual({ id: 7, label: 'Principal', address: 'Av. Uno 1', ubigeo: '150101', country: 'US', is_primary: true })
    expect(out[1]).toMatchObject({ id: 9, label: 'Almacén', ubigeo: '150102', country: 'CO', is_primary: false })
    expect(out.filter((a) => a.is_primary)).toHaveLength(1)
  })

  it('la «principal virtual» (id 0) se trata como nueva', () => {
    expect(draftFromAddress({ id: 0, label: 'Principal', address: 'X', ubigeo: '', is_primary: true }).id).toBeUndefined()
  })
})

describe('ContactAddressesEditor (Tukichef)', () => {
  it('agrega, hace principal y quita direcciones; el ubigeo solo admite dígitos', () => {
    const onChange = vi.fn()
    const onMakePrimary = vi.fn()
    const r = row({ key: 'k1', label: 'Almacén' })
    render(<ContactAddressesEditor extras={[r]} onChange={onChange} onMakePrimary={onMakePrimary} />)
    fireEvent.click(screen.getByText('Agregar dirección'))
    expect(onChange).toHaveBeenLastCalledWith([r, expect.objectContaining({ address: '' })])
    fireEvent.click(screen.getByText('Hacer principal'))
    expect(onMakePrimary).toHaveBeenCalledWith('k1')
    fireEvent.change(screen.getByPlaceholderText(/ubigeo/i), { target: { value: '15a01' } })
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ key: 'k1', ubigeo: '1501' })])
    fireEvent.click(screen.getByTitle('Quitar'))
    expect(onChange).toHaveBeenLastCalledWith([])
  })

  it('no deja pasar del tope de direcciones', () => {
    const extras = Array.from({ length: MAX_CONTACT_ADDRESSES - 1 }, (_, i) => row({ key: `k${i}` }))
    render(<ContactAddressesEditor extras={extras} onChange={vi.fn()} onMakePrimary={vi.fn()} />)
    expect((screen.getByText('Agregar dirección').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })
})
