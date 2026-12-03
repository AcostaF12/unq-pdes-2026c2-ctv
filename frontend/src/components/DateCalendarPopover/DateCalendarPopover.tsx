import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../Icons/Icons'
import './DateCalendarPopover.css'

const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do']
const MONTHS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

function parseIsoDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
  return dt
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0')
  const d = String(day).padStart(2, '0')
  return `${year}-${m}-${d}`
}

function formatTriggerLabel(iso: string): string {
  const dt = parseIsoDate(iso)
  if (!dt) return ''
  return `${dt.getDate()} ${MONTHS[dt.getMonth()].slice(0, 3).toLowerCase()} ${dt.getFullYear()}`
}

interface Props {
  id?: string
  label: string
  value: string
  onChange: (value: string) => void
  availableDates?: Set<string> | string[]
  placeholder?: string
}

export function DateCalendarPopover({
  id,
  label,
  value,
  onChange,
  availableDates,
  placeholder = 'Todas las fechas',
}: Props) {
  const autoId = useId()
  const triggerId = id ?? `${autoId}-trigger`
  const popoverId = `${autoId}-calendar`
  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  const availableSet = useMemo(() => {
    if (!availableDates) return new Set<string>()
    return availableDates instanceof Set ? availableDates : new Set(availableDates)
  }, [availableDates])

  const initialCursor = useMemo(() => {
    const selected = parseIsoDate(value)
    if (selected) return new Date(selected.getFullYear(), selected.getMonth(), 1)
    if (availableSet.size > 0) {
      const sorted = Array.from(availableSet).sort()
      const first = parseIsoDate(sorted[0])
      if (first) return new Date(first.getFullYear(), first.getMonth(), 1)
    }
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  }, [value, availableSet])

  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState<Date>(initialCursor)

  const toggleOpen = () => {
    setOpen((prev) => {
      if (!prev) {
        setViewMonth(initialCursor)
      }
      return !prev
    })
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onEscape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onEscape)
    }
  }, [open])

  const todayIso = useMemo(() => {
    const now = new Date()
    return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate())
  }, [])

  const year = viewMonth.getFullYear()
  const monthIndex = viewMonth.getMonth()
  const firstDayOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()

  const cells = useMemo(() => {
    const list: Array<{ day: number; iso: string } | null> = []
    for (let i = 0; i < firstDayOffset; i += 1) {
      list.push(null)
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      list.push({ day, iso: toIsoDate(year, monthIndex, day) })
    }
    return list
  }, [firstDayOffset, daysInMonth, year, monthIndex])

  const stepMonth = (delta: number) => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1))
  }

  const pickDate = (iso: string) => {
    onChange(iso)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const clearDate = () => {
    onChange('')
    setOpen(false)
    triggerRef.current?.focus()
  }

  const onGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    const iso = target.getAttribute('data-iso')
    if (!iso) return
    const dt = parseIsoDate(iso)
    if (!dt) return

    let dayOffset: number
    if (e.key === 'ArrowRight') dayOffset = 1
    else if (e.key === 'ArrowLeft') dayOffset = -1
    else if (e.key === 'ArrowDown') dayOffset = 7
    else if (e.key === 'ArrowUp') dayOffset = -7
    else return

    e.preventDefault()
    const next = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + dayOffset)
    const nextIso = toIsoDate(next.getFullYear(), next.getMonth(), next.getDate())
    if (next.getMonth() !== monthIndex || next.getFullYear() !== year) {
      setViewMonth(new Date(next.getFullYear(), next.getMonth(), 1))
    }
    requestAnimationFrame(() => {
      const btn = gridRef.current?.querySelector<HTMLButtonElement>(`button[data-iso="${nextIso}"]`)
      btn?.focus()
    })
  }

  const displayText = value ? formatTriggerLabel(value) : placeholder

  return (
    <div className="field date-cal" ref={wrapperRef}>
      <label className="field__label" htmlFor={triggerId}>
        {label}
      </label>
      <div className="date-cal__control">
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          className={value ? 'date-cal__trigger date-cal__trigger--set' : 'date-cal__trigger'}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          onClick={toggleOpen}
        >
          <span className="date-cal__trigger-icon" aria-hidden="true">
            <CalendarIcon size={15} />
          </span>
          <span className="date-cal__trigger-value">{displayText}</span>
        </button>
        {value ? (
          <button
            type="button"
            className="date-cal__clear"
            aria-label="Limpiar fecha"
            onClick={() => onChange('')}
          >
            <CloseIcon size={13} />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          id={popoverId}
          className="date-cal__popover"
          role="dialog"
          aria-modal="false"
          aria-label={`Calendario de ${label.toLowerCase()}`}
        >
          <div className="date-cal__head">
            <button
              type="button"
              className="date-cal__nav"
              aria-label="Mes anterior"
              onClick={() => stepMonth(-1)}
            >
              <ChevronLeftIcon size={16} />
            </button>
            <span className="date-cal__month" aria-live="polite">
              {MONTHS[monthIndex]} {year}
            </span>
            <button
              type="button"
              className="date-cal__nav"
              aria-label="Mes siguiente"
              onClick={() => stepMonth(1)}
            >
              <ChevronRightIcon size={16} />
            </button>
          </div>

          <div className="date-cal__weekdays" aria-hidden="true">
            {WEEKDAYS.map((wd) => (
              <span key={wd}>{wd}</span>
            ))}
          </div>

          <div
            ref={gridRef}
            className="date-cal__grid"
            role="grid"
            aria-label={`${MONTHS[monthIndex]} ${year}`}
            onKeyDown={onGridKeyDown}
          >
            {cells.map((cell, idx) => {
              if (!cell) {
                return <span key={`empty-${idx}`} className="date-cal__empty" aria-hidden="true" />
              }
              const isSelected = cell.iso === value
              const isToday = cell.iso === todayIso
              const hasFlight = availableSet.has(cell.iso)
              const cls = [
                'date-cal__day',
                isSelected ? 'date-cal__day--selected' : '',
                isToday ? 'date-cal__day--today' : '',
                hasFlight ? 'date-cal__day--flight' : '',
              ]
                .filter(Boolean)
                .join(' ')

              return (
                <button
                  key={cell.iso}
                  type="button"
                  data-iso={cell.iso}
                  data-has-flight={hasFlight ? 'true' : undefined}
                  className={cls}
                  aria-pressed={isSelected}
                  aria-label={`${cell.day} de ${MONTHS[monthIndex]} de ${year}${hasFlight ? ', con vuelos disponibles' : ''}`}
                  onClick={() => pickDate(cell.iso)}
                >
                  <span>{cell.day}</span>
                  {hasFlight ? <span className="date-cal__dot" aria-hidden="true" /> : null}
                </button>
              )
            })}
          </div>

          <div className="date-cal__foot">
            {availableSet.size > 0 ? (
              <span className="date-cal__legend">
                <span className="date-cal__legend-dot" aria-hidden="true" />
                Fechas con vuelos
              </span>
            ) : (
              <span className="date-cal__legend">Seleccioná un día</span>
            )}
            <div className="date-cal__foot-actions">
              {value ? (
                <button type="button" className="date-cal__action" onClick={clearDate}>
                  Todas las fechas
                </button>
              ) : null}
              <button
                type="button"
                className="date-cal__action date-cal__action--close"
                onClick={() => setOpen(false)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
