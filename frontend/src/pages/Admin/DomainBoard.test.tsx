import { describe, expect, it } from 'vitest'
import { render as renderUI, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { adminDomain } from '../../test/adminDomain'
import { DomainBoard } from './DomainBoard'

function render(ui: Parameters<typeof renderUI>[0]) { return renderUI(ui, { wrapper: MemoryRouter }) }

function panel(name: string): HTMLElement {
  return screen.getByRole('region', { name })
}

describe('DomainBoard', () => {
  it('shows the totals of the business and who sells the most', () => {
    render(<DomainBoard domain={adminDomain} />)

    const totals = within(panel('Negocio')).getByLabelText('Totales del negocio')
    expect(within(totals).getByText('Compras vigentes').closest('div')).toHaveTextContent('18')
    expect(within(totals).getByText('Ingresos').closest('div')).toHaveTextContent(/27\.000/)
    expect(within(totals).getByText('Ingresos en 24 h').closest('div')).toHaveTextContent(/7\.500/)
    expect(within(totals).getByText('Canceladas').closest('div')).toHaveTextContent(/10\s?% de las compras/)
    expect(within(totals).getByText('Paquetes publicados').closest('div')).toHaveTextContent('3 archivados · 1 ocultos')
    expect(within(totals).getByText('Puntaje promedio').closest('div')).toHaveTextContent('8,4')

    const agencies = within(screen.getByRole('list', { name: 'Agencias que más venden' })).getAllByRole('listitem')
    expect(agencies).toHaveLength(2)
    expect(agencies[0]).toHaveTextContent('Despegar')
    expect(agencies[0]).toHaveTextContent(/11 · .*16\.500/)
    expect(screen.getByRole('list', { name: 'Destinos más vendidos' })).toHaveTextContent('París')
    expect(screen.getByRole('link', { name: 'Ver la evolución en el dashboard de negocio' })).toHaveAttribute(
      'href',
      'http://localhost:3001/d/ctv-domain',
    )
  })

  it('tells why purchases did not end in a ticket and where their time went', () => {
    render(<DomainBoard domain={adminDomain} />)

    const outcomes = within(screen.getByRole('list', { name: 'Compras: cómo terminaron' })).getAllByRole('listitem')
    expect(outcomes.map((item) => item.textContent)).toEqual([
      expect.stringMatching(/^Completada7 · 70\s?%$/),
      expect.stringMatching(/^Sin lugar2 · 20\s?%$/),
      expect.stringMatching(/^Vuelos no responde1 · 10\s?%$/),
    ])
    expect(outcomes[0]).toHaveAttribute('data-tone', 'ok')
    expect(outcomes[1]).toHaveAttribute('data-tone', 'wait')
    expect(outcomes[2]).toHaveAttribute('data-tone', 'bad')

    const steps = within(screen.getByRole('list', { name: 'Compras: tiempo por paso' })).getAllByRole('listitem')
    expect(steps.map((item) => item.textContent)).toEqual([
      'Leer el paquete10 ms',
      'Vender los asientos350 ms',
      'Guardar la compra25 ms',
    ])
  })

  it('does not invent a rate for a flow that has not run', () => {
    render(<DomainBoard domain={adminDomain} />)

    expect(screen.getByText('Sin intentos desde que arrancó el proceso.')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Cancelaciones: cómo terminaron' })).not.toBeInTheDocument()
    const steps = within(screen.getByRole('list', { name: 'Cancelaciones: tiempo por paso' })).getAllByRole('listitem')
    expect(steps).toHaveLength(4)
    expect(steps[2]).toHaveTextContent('Devolver asientos—')
  })

  it('shows the concurrency of the purchase and flags a seat that could not be given back', () => {
    const { rerender } = render(<DomainBoard domain={adminDomain} />)

    const stats = within(panel('Concurrencia de la compra')).getByLabelText('Concurrencia de la compra', { selector: 'dl' })
    expect(within(stats).getByText('Compras en curso').closest('div')).toHaveTextContent('3')
    expect(within(stats).getByText('Llamadas a vuelos').closest('div')).toHaveTextContent('6 / 16')
    expect(within(stats).getByText('Sin resultados').closest('div')).toHaveTextContent(/25\s?% de las búsquedas/)
    expect(within(stats).getByText('p95 de la búsqueda').closest('div')).toHaveTextContent('85 ms')
    expect(within(stats).getByText('Asientos devueltos').closest('div')).not.toHaveClass('admin-ops__stat--hot')

    rerender(
      <DomainBoard
        domain={{
          ...adminDomain,
          compensations: { succeeded: 2, failed: 1 },
          flightCalls: { active: 16, queued: 4, max: 16 },
        }}
      />,
    )

    const lost = screen.getByText('Asientos devueltos').closest('div')
    expect(lost).toHaveClass('admin-ops__stat--hot')
    expect(lost).toHaveTextContent('1 no se pudieron devolver')
    expect(screen.getByText('En cola').closest('div')).toHaveClass('admin-ops__stat--hot')
  })

  it('lets each operation be followed to its trace and its logs', () => {
    render(<DomainBoard domain={adminDomain} />)

    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(2)
    expect(rows[0]).toHaveTextContent('Compra')
    expect(rows[0]).toHaveTextContent('Sin lugar')
    expect(rows[0]).toHaveTextContent('París Romántico')
    expect(rows[0]).toHaveTextContent('Leer el paquete 3 ms · Vender los asientos 179 ms')
    expect(within(rows[0]).getByRole('link', { name: /^Traza de la compra/ })).toHaveAttribute(
      'href',
      'http://localhost:9411/zipkin/traces/6b10336b430040541e99f6c02ab51b9c',
    )
    expect(within(rows[0]).getByRole('link', { name: /^Logs de la compra/ })).toHaveAttribute(
      'href',
      expect.stringContaining("http://localhost:5601/app/discover#/?_g=(time:(from:'2026-11-26T14%3A48%3A40.000Z'"),
    )
    expect(within(rows[0]).getByRole('link', { name: /^Logs de la compra/ })).toHaveAttribute(
      'href',
      expect.stringContaining('traceId:%226b10336b430040541e99f6c02ab51b9c%22'),
    )
    expect(rows[1]).toHaveTextContent('París Romántico · compra 31')
    expect(within(rows[1]).queryByRole('link')).not.toBeInTheDocument()
  })

  it('says so when there is nothing to show yet', () => {
    render(<DomainBoard domain={{ ...adminDomain, business: null, recent: [] }} />)

    expect(panel('Negocio')).toHaveTextContent('La base todavía no respondió los totales.')
    expect(screen.getByText('Todavía no hubo compras ni cancelaciones en este proceso.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
