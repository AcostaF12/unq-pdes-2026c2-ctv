import { useEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import type { TravelPackageDetail } from '../../api/packages'
import type { Purchase } from '../../api/purchases'
import { confirmationCode, formatFlightWhen, seatsLabel } from '../../lib/format'
import { Button } from '../Button/Button'
import './CheckoutDialog.css'

export type CheckoutStatus = 'review' | 'processing' | 'success'

interface CheckoutDialogProps {
  detail: TravelPackageDetail
  passengerName: string
  status: CheckoutStatus
  purchase?: Purchase
  error?: string | null
  checking?: boolean
  availabilityError?: string | null
  onRetry?: () => void
  onConfirm: () => void
  onClose: () => void
}

const STEPS = ['Reservando asiento de ida', 'Reservando asiento de vuelta', 'Confirmando tu compra']

const CONFETTI = Array.from({ length: 12 }, (_, index) => ({
  left: `${(index * 61 + 8) % 94}%`,
  delay: `${(index % 5) * 100}ms`,
  hue: index % 3,
  drift: `${((index * 31) % 48) - 24}px`,
}))

function PlaneGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
      <path d="M21 12.2c0-.6-.5-1.1-1.2-1.2l-5.6-.8-3.8-6.4c-.2-.3-.5-.5-.9-.5H8.2c-.4 0-.7.4-.5.8l2 5.7-4.8-.7-1.4-2c-.2-.2-.4-.4-.7-.4H2c-.4 0-.6.4-.5.7L2.8 12l-1.3 4.2c-.1.4.2.7.5.7h.8c.3 0 .6-.1.7-.4l1.4-2 4.8-.7-2 5.7c-.2.4.1.8.5.8h1.3c.4 0 .7-.2.9-.5l3.8-6.4 5.6-.8c.7-.1 1.2-.6 1.2-1.2z" />
    </svg>
  )
}

const FOCUSABLE = 'a[href], button:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function CheckoutDialog({
  detail,
  passengerName,
  status,
  purchase,
  error,
  checking = false,
  availabilityError,
  onRetry,
  onConfirm,
  onClose,
}: CheckoutDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const busy = status === 'processing'
  const soldOut = [detail.outboundFlight, detail.returnFlight].some(
    (flight) => flight != null && flight.availability <= 0,
  )

  useEffect(() => {
    returnFocusRef.current = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      // The opener may have become disabled (e.g. "Comprar" after buying): fall back to <main>.
      const opener = returnFocusRef.current
      if (opener?.isConnected && !opener.hasAttribute('disabled')) {
        opener.focus()
      } else {
        document.getElementById('main-content')?.focus()
      }
    }
  }, [])

  // Move focus into the dialog whenever its content changes phase.
  useEffect(() => {
    const target = dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]')
    ;(target ?? dialogRef.current)?.focus()
  }, [status])

  // Escape closes the dialog wherever the focus is, except while the purchase is in flight.
  useEffect(() => {
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onClose()
      }
    }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [busy, onClose])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !dialogRef.current) {
      return
    }
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (items.length === 0) {
      event.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      className="checkout__backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        className={`checkout checkout--${status}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {status === 'review' || status === 'processing' || (status === 'success' && purchase) ? (
          <ol className="checkout__stepper" aria-label="Progreso de reserva">
            <li className={status === 'review' ? 'checkout__stepper-item checkout__stepper-item--active' : 'checkout__stepper-item checkout__stepper-item--done'}>
              <span className="checkout__stepper-num" aria-hidden="true">1</span>
              <span>Revisión</span>
            </li>
            <li
              className={
                status === 'processing'
                  ? 'checkout__stepper-item checkout__stepper-item--active'
                  : status === 'success'
                    ? 'checkout__stepper-item checkout__stepper-item--done'
                    : 'checkout__stepper-item'
              }
            >
              <span className="checkout__stepper-num" aria-hidden="true">2</span>
              <span>Reserva</span>
            </li>
            <li className={status === 'success' ? 'checkout__stepper-item checkout__stepper-item--active' : 'checkout__stepper-item'}>
              <span className="checkout__stepper-num" aria-hidden="true">3</span>
              <span>Confirmación</span>
            </li>
          </ol>
        ) : null}

        {status === 'review' ? (
          <div key="review" className="checkout__stage">
            <p className="checkout__eyebrow">Último paso</p>
            <h2 id="checkout-title" className="checkout__title">
              Confirmá tu compra
            </h2>
            <dl className="checkout__summary">
              <div>
                <dt>Paquete</dt>
                <dd>{detail.name}</dd>
              </div>
              <div>
                <dt>Ruta</dt>
                <dd>
                  {detail.origin.name} → {detail.destination.name}
                </dd>
              </div>
              <div>
                <dt>Hotel</dt>
                <dd>
                  {detail.hotel.name} · {detail.agency.name}
                </dd>
              </div>
              {detail.outboundFlight ? (
                <div>
                  <dt>Ida</dt>
                  <dd>
                    {formatFlightWhen(detail.outboundFlight.flightDate, detail.outboundFlight.departureTime)}
                    <span className={`checkout__seats checkout__seats--${seatsLabel(detail.outboundFlight.availability).tone}`}>
                      {seatsLabel(detail.outboundFlight.availability).text}
                    </span>
                  </dd>
                </div>
              ) : null}
              {detail.returnFlight ? (
                <div>
                  <dt>Vuelta</dt>
                  <dd>
                    {formatFlightWhen(detail.returnFlight.flightDate, detail.returnFlight.departureTime)}
                    <span className={`checkout__seats checkout__seats--${seatsLabel(detail.returnFlight.availability).tone}`}>
                      {seatsLabel(detail.returnFlight.availability).text}
                    </span>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Pasajero</dt>
                <dd>{passengerName}</dd>
              </div>
            </dl>
            <div className="checkout__total">
              <div>
                <span>Total a pagar</span>
                <small className="checkout__total-note">Precio final en USD · Vuelos + hotel incluidos</small>
              </div>
              <strong>USD {detail.price}</strong>
            </div>
            {error ? (
              <p className="catalog__error" role="alert">
                {error}
              </p>
            ) : null}
            {checking ? <p role="status" className="catalog__muted">Verificando precio y disponibilidad…</p> : null}
            {availabilityError ? <p role="alert" className="catalog__error">{availabilityError}{' '}<Button type="button" variant="ghost" onClick={onRetry} disabled={checking}>Actualizar disponibilidad</Button></p> : null}
            {soldOut ? (
              <p className="catalog__error" role="alert">
                Uno de los vuelos ya no tiene asientos disponibles.
              </p>
            ) : null}
            <div className="checkout__actions">
              <Button type="button" onClick={onConfirm} disabled={soldOut || checking || Boolean(availabilityError)} data-autofocus>
                Confirmar compra
              </Button>
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}

        {status === 'processing' ? (
          <div key="processing" className="checkout__stage checkout__processing" role="status" aria-live="polite">
            <h2 id="checkout-title" className="checkout__title">
              Procesando tu compra
            </h2>
            <div className="checkout__runway" aria-hidden="true">
              <span className="checkout__runway-line" />
              <span className="checkout__runway-plane">
                <PlaneGlyph />
              </span>
            </div>
            <ol className="checkout__steps">
              {STEPS.map((step, index) => (
                <li key={step} className="checkout__step" style={{ ['--step' as string]: index }}>
                  <span className="checkout__step-dot" aria-hidden="true" />
                  {step}
                </li>
              ))}
            </ol>
            <p className="catalog__muted">No cierres esta ventana.</p>
          </div>
        ) : null}

        {status === 'success' && purchase ? (
          <div key="success" className="checkout__stage checkout__success">
            <div className="checkout__confetti" aria-hidden="true">
              {CONFETTI.map((piece, index) => (
                <span
                  key={index}
                  className={`checkout__confetti-piece checkout__confetti-piece--${piece.hue}`}
                  style={{ left: piece.left, animationDelay: piece.delay, ['--drift' as string]: piece.drift }}
                />
              ))}
            </div>
            <p className="checkout__eyebrow">¡Listo, {passengerName.split(' ')[0]}!</p>
            <h2 id="checkout-title" className="checkout__title">
              Compra confirmada
            </h2>
            <p className="checkout__message">
              Compra realizada. Los asientos de ida y vuelta quedaron reservados.
            </p>
            <div className="boarding-pass">
              <div className="boarding-pass__main">
                <p className="boarding-pass__label">Código de reserva</p>
                <p className="boarding-pass__code">{confirmationCode(purchase.id)}</p>
                <div className="boarding-pass__route" aria-hidden="true">
                  <span>{detail.origin.code}</span>
                  <span className="boarding-pass__plane">
                    <PlaneGlyph />
                  </span>
                  <span>{detail.destination.code}</span>
                </div>
                <p className="boarding-pass__name">{detail.name}</p>
                <p className="boarding-pass__meta">Pasajero: {passengerName}</p>
              </div>
              <div className="boarding-pass__stub">
                <p className="boarding-pass__label">Abonado</p>
                <p className="boarding-pass__price">USD {purchase.purchasePrice}</p>
                <span className="boarding-pass__barcode" aria-hidden="true" />
              </div>
              <span className="boarding-pass__stamp" aria-hidden="true">
                Confirmada
              </span>
            </div>
            <div className="checkout__actions">
              <Link className="empty-state__cta" to={`/purchases/${purchase.id}`} data-autofocus>
                Ver detalle de mi compra
              </Link>
              <Button type="button" variant="ghost" onClick={onClose}>
                Seguir explorando
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  )
}
