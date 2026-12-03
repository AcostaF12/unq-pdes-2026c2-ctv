import { useState, type FormEvent } from 'react'
import { getApiErrorMessage } from '../../api/errors'
import { Button } from '../Button/Button'
import { SparklesIcon } from '../Icons/Icons'
import './Reviews.css'

interface ReviewComposerProps {
  onSubmit: (score: number, comment: string | undefined) => Promise<unknown> | void
  isPending: boolean
  error?: unknown
  compact?: boolean
  onCancel?: () => void
}

const SCORE_LABELS: { min: number; label: string; tone: 'bad' | 'wait' | 'ok' | 'great' }[] = [
  { min: 9, label: 'Excelente', tone: 'great' },
  { min: 7, label: 'Muy bueno', tone: 'ok' },
  { min: 5, label: 'Regular', tone: 'wait' },
  { min: 0, label: 'Mejorable', tone: 'bad' },
]

const QUICK_PROMPTS = [
  'Excelente hotel',
  'Vuelos puntuales',
  'Gran ubicación',
  'Muy buena atención',
]

function scoreMeta(score: number) {
  return SCORE_LABELS.find((item) => score >= item.min) ?? SCORE_LABELS[SCORE_LABELS.length - 1]
}

export function ReviewComposer({
  onSubmit,
  isPending,
  error,
  compact = false,
  onCancel,
}: ReviewComposerProps) {
  const [score, setScore] = useState(8)
  const [comment, setComment] = useState('')

  const meta = scoreMeta(score)

  const appendPrompt = (phrase: string) => {
    setComment((current) => {
      const trimmed = current.trim()
      if (!trimmed) return phrase
      if (trimmed.toLowerCase().includes(phrase.toLowerCase())) return current
      return `${trimmed}. ${phrase}`
    })
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const clean = comment.trim()
    await onSubmit(score, clean || undefined)
  }

  return (
    <form
      className={compact ? 'review-composer review-composer--compact' : 'catalog__form review-composer'}
      onSubmit={handleSubmit}
    >
      <div className="review-composer__head">
        <div>
          <p className="review-composer__eyebrow">Tu opinión importa</p>
          <h3 className="review-composer__title">Calificá tu experiencia</h3>
        </div>
        <span className={`review-composer__mood review-composer__mood--${meta.tone}`} aria-live="polite">
          {score}/10 · {meta.label}
        </span>
      </div>

      <fieldset className="score-picker">
        <legend>Puntaje (0-10)</legend>
        <div className="score-picker__options">
          {Array.from({ length: 11 }, (_, value) => (
            <label key={value} className="score-picker__option">
              <input
                type="radio"
                name="review-score"
                value={value}
                checked={score === value}
                onChange={() => setScore(value)}
              />
              <span>{value}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="review-composer__prompts" aria-label="Sugerencias rápidas">
        <span className="review-composer__prompts-label">
          <SparklesIcon size={13} />
          Ideas rápidas:
        </span>
        <div className="review-composer__prompts-list">
          {QUICK_PROMPTS.map((phrase) => (
            <button
              key={phrase}
              type="button"
              className="review-composer__prompt-chip"
              onClick={() => appendPrompt(phrase)}
            >
              + {phrase}
            </button>
          ))}
        </div>
      </div>

      <label className="field review-composer__field">
        <span className="review-composer__label-row">
          <span className="field__label">Comentario</span>
          <span className="review-composer__counter">{comment.length} / 500</span>
        </span>
        <textarea
          className="field__input review-composer__textarea"
          rows={compact ? 3 : 4}
          maxLength={500}
          placeholder="Contá qué te pareció el hotel, la puntualidad de los vuelos y la organización..."
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </label>

      {error ? (
        <p className="catalog__error" role="alert">
          {getApiErrorMessage(error) ?? 'No se pudo publicar la reseña.'}
        </p>
      ) : null}

      <div className="review-composer__actions">
        <Button type="submit" loading={isPending}>
          Publicar reseña
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={isPending}>
            Cancelar
          </Button>
        ) : null}
      </div>
    </form>
  )
}
