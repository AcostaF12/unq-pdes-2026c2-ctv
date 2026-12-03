import type { PointerEvent } from 'react'

const pendingFrames = new WeakMap<HTMLElement, number>()

/** Updates `--mx`/`--my` spotlight and subtle `--rx`/`--ry` 3D perspective tilt once per animation frame. */
export function updateCardSpotlight(event: PointerEvent<HTMLElement>) {
  const target = event.currentTarget
  const clientX = event.clientX
  const clientY = event.clientY
  const previous = pendingFrames.get(target)
  if (previous !== undefined && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(previous)
  }
  const apply = () => {
    pendingFrames.delete(target)
    const rect = target.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) {
      return
    }
    const x = clientX - rect.left
    const y = clientY - rect.top
    const nx = (x / rect.width - 0.5) * 2
    const ny = (y / rect.height - 0.5) * 2
    target.style.setProperty('--mx', `${x}px`)
    target.style.setProperty('--my', `${y}px`)
    target.style.setProperty('--rx', `${(-ny * 2.8).toFixed(2)}deg`)
    target.style.setProperty('--ry', `${(nx * 2.8).toFixed(2)}deg`)
  }
  if (typeof requestAnimationFrame === 'function') {
    pendingFrames.set(target, requestAnimationFrame(apply))
  } else {
    apply()
  }
}

export function resetCardSpotlight(event: PointerEvent<HTMLElement>) {
  const target = event.currentTarget
  const previous = pendingFrames.get(target)
  if (previous !== undefined && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(previous)
    pendingFrames.delete(target)
  }
  target.style.setProperty('--rx', '0deg')
  target.style.setProperty('--ry', '0deg')
}
