import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon } from '../Icons/Icons'
import './FormDialog.css'

interface Props {
  title: string
  busy?: boolean
  onClose: () => void
  children: ReactNode
}

export function FormDialog({ title, busy = false, onClose, children }: Props) {
  const titleId = useId()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement as HTMLElement | null
    const overflow = document.body.style.overflow
    dialog?.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog?.close()
      document.body.style.overflow = overflow
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  return createPortal(
    <dialog
      ref={ref}
      className="form-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <header className="form-dialog__header">
        <h2 id={titleId}>{title}</h2>
        <button type="button" aria-label="Cerrar formulario" disabled={busy} onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  )
}
