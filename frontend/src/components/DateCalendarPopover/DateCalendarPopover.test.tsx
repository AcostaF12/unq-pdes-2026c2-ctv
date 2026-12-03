import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DateCalendarPopover } from './DateCalendarPopover'

describe('DateCalendarPopover', () => {
  it('opens calendar on available flight month, marks flight dates, and picks a date', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <DateCalendarPopover
        label="Fecha"
        value=""
        onChange={onChange}
        availableDates={['2026-07-14', '2026-07-20']}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Fecha/i }))
    expect(screen.getByText('Julio 2026')).toBeInTheDocument()

    const availableDay = screen.getByRole('button', {
      name: /14 de Julio de 2026, con vuelos disponibles/i,
    })
    expect(availableDay).toHaveAttribute('data-has-flight', 'true')

    await user.click(availableDay)
    expect(onChange).toHaveBeenCalledWith('2026-07-14')
  })

  it('supports month navigation and clearing a selected date', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(<DateCalendarPopover label="Fecha" value="2026-07-14" onChange={onChange} />)

    expect(screen.getByRole('button', { name: /^Fecha$/i })).toHaveTextContent('14 jul 2026')
    await user.click(screen.getByRole('button', { name: 'Limpiar fecha' }))
    expect(onChange).toHaveBeenCalledWith('')

    await user.click(screen.getByRole('button', { name: /^Fecha$/i }))
    await user.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    expect(screen.getByText('Agosto 2026')).toBeInTheDocument()
  })
})
