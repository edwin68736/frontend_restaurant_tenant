import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { PortalModal } from '@/components/ui/PortalModal'
import { CashSessionOpenModal } from './CashSessionOpenModal'

const cash = vi.hoisted(() => ({ openModal: false }))
vi.mock('@/contexts/CashSessionContext', () => ({
  useCashSession: () => ({ openModal: cash.openModal, setOpenModal: vi.fn(), openMySession: vi.fn() }),
}))
vi.mock('@/contexts/BackendConnectivityContext', () => ({ useBackendConnectivity: () => ({ isOffline: false }) }))
vi.mock('@/contexts/BranchContext', () => ({ useBranch: () => ({ activeBranch: { name: 'Principal' } }) }))
vi.mock('@/components/cash/CashOpenSessionForm', () => ({ CashOpenSessionForm: () => <div>teclado</div> }))

afterEach(cleanup)

// «Abrir caja» desde otra ventana (compra de insumos, cobro) debe quedar encima de ella.
describe('ventana para abrir caja', () => {
  const screenTree = () => (
    <div>
      <PortalModal open onClose={() => {}}>
        <div>Comprar insumos</div>
      </PortalModal>
      <CashSessionOpenModal />
    </div>
  )

  it('se abre en document.body, en la capa de las ventanas y después de la que ya estaba', () => {
    cash.openModal = false
    const view = render(screenTree())
    cash.openModal = true
    view.rerender(screenTree())

    const overlayOf = (text: string) => {
      let node: HTMLElement = screen.getByText(text)
      while (node.parentElement && node.parentElement !== document.body) node = node.parentElement
      return node
    }
    const purchase = overlayOf('Comprar insumos')
    const box = overlayOf('Abrir mi caja')
    expect(box.parentElement).toBe(document.body)
    expect(box.className).toContain('z-[300]')
    expect(purchase.className).toContain('z-[300]')
    // Misma capa: manda el orden, y la de caja va después.
    expect(purchase.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
