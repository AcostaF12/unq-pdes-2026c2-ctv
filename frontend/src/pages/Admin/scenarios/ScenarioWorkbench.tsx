import { useState, type ClipboardEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listAgencies } from '../../../api/agencies'
import { getApiErrorMessage } from '../../../api/errors'
import { listFlights } from '../../../api/flights'
import {
  createPackage,
  getPackage,
  searchAdminPackages,
  searchPackages,
  type TravelPackage,
  type TravelPackagePayload,
} from '../../../api/packages'
import { Button } from '../../../components/Button/Button'
import { EmptyState } from '../../../components/EmptyState/EmptyState'
import { FormDialog } from '../../../components/FormDialog/FormDialog'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ClipboardIcon,
  CopyIcon,
  PlayIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from '../../../components/Icons/Icons'
import { Input } from '../../../components/Input/Input'
import { ListSkeleton } from '../../../components/ListSkeleton/ListSkeleton'
import { PackageForm } from '../../../components/PackageForm/PackageForm'
import { Select } from '../../../components/Select/Select'
import { queryKeys } from '../../../query/keys'
import { formatMetric } from '../systemLabels'
import {
  SCENARIO_PRESETS,
  STEP_LABELS,
  buildK6Command,
  buildPresetScenario,
  buildScenarioProfile,
  computeRunMetrics,
  createStep,
  packageToBinding,
  parsePastedPayload,
  serializeScenario,
  type ScenarioDefinition,
  type ScenarioProfilePoint,
  type ScenarioRunResult,
  type ScenarioStep,
  type ScenarioStepKind,
} from './scenarioModel'
import './ScenarioWorkbench.css'

const SAMPLE_K6_PASTE = `http_req_duration..........: avg=112.4ms min=21ms med=94ms max=420ms p(90)=210ms p(95)=284.5ms
http_reqs..................: 180 18.0/s
purchases_succeeded........: 5
purchases_rejected.........: 7
purchases_unexpected.......: 0
checks.....................: 100.00%`

interface ScenarioWorkbenchProps {
  onRefreshSnapshot?: () => void
}

function ScenarioGraph({
  scenario,
  points,
  activeRun,
}: {
  scenario: ScenarioDefinition
  points: ScenarioProfilePoint[]
  activeRun: ScenarioRunResult | null
}) {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const safeIndex = Math.min(selectedIndex, Math.max(0, points.length - 1))
  const focused = points[safeIndex] ?? points[0]

  const width = 760
  const height = 210
  const padX = 36
  const padTop = 20
  const padBottom = 28
  const innerW = width - padX * 2
  const innerH = height - padTop - padBottom

  const maxVus = Math.max(...points.map((p) => p.vus), scenario.peakVus, 1)
  const maxLat = Math.max(
    scenario.thresholdP95Ms * 1.15,
    ...points.map((p) => p.measuredLatencyMs ?? p.expectedLatencyMs),
    200,
  )

  const thresholdY = padTop + innerH - (Math.min(scenario.thresholdP95Ms, maxLat) / maxLat) * innerH
  const stepX = points.length <= 1 ? 0 : innerW / (points.length - 1)
  const barWidth = Math.max(10, Math.min(28, (innerW / Math.max(points.length, 1)) * 0.48))

  const coords = points.map((pt, idx) => {
    const x = padX + (points.length === 1 ? innerW / 2 : idx * stepX)
    const vusY = padTop + innerH - (pt.vus / maxVus) * innerH
    const latValue = pt.measuredLatencyMs ?? pt.expectedLatencyMs
    const latH = (Math.min(latValue, maxLat) / maxLat) * innerH
    const latY = padTop + innerH - latH
    return { ...pt, x, vusY, latY, latH, latValue }
  })

  const vusLine = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.vusY.toFixed(1)}`).join(' ')
  const vusArea =
    coords.length > 0
      ? `${vusLine} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
      : ''

  return (
    <div className="scenario-wb__graph-card">
      <div className="scenario-wb__graph-top">
        <div className="scenario-wb__legend" aria-label="Leyenda de la gráfica">
          <span>
            <i className="scenario-wb__swatch scenario-wb__swatch--vus" aria-hidden="true" /> VUs / Concurrencia
          </span>
          <span>
            <i className="scenario-wb__swatch scenario-wb__swatch--latency" aria-hidden="true" />{' '}
            {activeRun ? 'Latencia medida / pegada (ms)' : 'Latencia estimada (ms)'}
          </span>
          <span>
            <i className="scenario-wb__swatch scenario-wb__swatch--threshold" aria-hidden="true" /> Umbral p95 (
            {scenario.thresholdP95Ms} ms)
          </span>
        </div>
        {scenario.targetPackage ? (
          <span className="admin-badge admin-badge--ok">
            Paquete: {scenario.targetPackage.name}
          </span>
        ) : null}
      </div>

      <svg
        className="scenario-wb__svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Gráfica de escenario ${scenario.name}`}
      >
        <line className="scenario-wb__grid-line" x1={padX} y1={padTop + innerH} x2={width - padX} y2={padTop + innerH} />
        <line className="scenario-wb__grid-line" x1={padX} y1={padTop + innerH / 2} x2={width - padX} y2={padTop + innerH / 2} />
        <line className="scenario-wb__threshold" x1={padX} y1={thresholdY} x2={width - padX} y2={thresholdY} />
        <text className="scenario-wb__threshold-label" x={width - padX} y={Math.max(12, thresholdY - 5)} textAnchor="end">
          p95 ≤ {scenario.thresholdP95Ms} ms
        </text>

        {coords.map((c) => {
          const isOver = c.latValue > scenario.thresholdP95Ms
          const barClass = [
            'scenario-wb__lat-bar',
            c.measuredLatencyMs !== null ? 'scenario-wb__lat-bar--measured' : '',
            isOver ? 'scenario-wb__lat-bar--over' : '',
          ]
            .filter(Boolean)
            .join(' ')
          return (
            <rect
              key={`bar-${c.index}`}
              className={barClass}
              x={c.x - barWidth / 2}
              y={c.latY}
              width={barWidth}
              height={Math.max(2, c.latH)}
              rx="4"
            />
          )
        })}

        {vusArea ? <path className="scenario-wb__vus-area" d={vusArea} /> : null}
        {vusLine ? <path className="scenario-wb__vus-line" d={vusLine} /> : null}

        {coords.map((c) => (
          <g key={`pt-${c.index}`}>
            <circle
              className={c.index === safeIndex ? 'scenario-wb__dot scenario-wb__dot--active' : 'scenario-wb__dot'}
              cx={c.x}
              cy={c.vusY}
              r={c.index === safeIndex ? 5.5 : 4}
              tabIndex={0}
              aria-label={`${c.label}: ${c.vus} VUs, ${c.latValue} ms, ${c.phase}`}
              onMouseEnter={() => setSelectedIndex(c.index)}
              onFocus={() => setSelectedIndex(c.index)}
            />
            {c.index === 0 || c.index === coords.length - 1 || c.index % 2 === 0 ? (
              <text className="scenario-wb__axis-label" x={c.x} y={height - 6} textAnchor="middle">
                {c.label}
              </text>
            ) : null}
          </g>
        ))}
      </svg>

      {focused ? (
        <div className="scenario-wb__readout" aria-live="polite">
          <span>
            <strong>{focused.label}</strong> · {focused.phase}
          </span>
          <span>
            <strong>{focused.vus} VUs</strong> ·{' '}
            {focused.measuredLatencyMs !== null
              ? `${focused.measuredLatencyMs} ms medidos`
              : `~${focused.expectedLatencyMs} ms esperados`}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function ScenarioWorkbench({ onRefreshSnapshot }: ScenarioWorkbenchProps) {
  const queryClient = useQueryClient()
  const [scenario, setScenario] = useState<ScenarioDefinition>(() => buildPresetScenario('last-seat-stress'))
  const [runs, setRuns] = useState<ScenarioRunResult[]>([])
  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pastedPayload, setPastedPayload] = useState<TravelPackagePayload | null>(null)
  const [stepClipboard, setStepClipboard] = useState<ScenarioStep | null>(null)
  const [newStepKind, setNewStepKind] = useState<ScenarioStepKind>('catalog-search')
  const [packageDialog, setPackageDialog] = useState<{ open: boolean; preset?: TravelPackage }>({ open: false })
  const [runningLive, setRunningLive] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const packagesQuery = useQuery({
    queryKey: [...queryKeys.packages.all, 'admin', 'workbench'],
    queryFn: () => searchAdminPackages({ page: 0, size: 50, sort: 'name,asc' }),
    retry: false,
  })
  const agenciesQuery = useQuery({
    queryKey: queryKeys.agencies,
    queryFn: listAgencies,
    retry: false,
  })

  const createPkgMutation = useMutation({
    mutationFn: (payload: TravelPackagePayload) => createPackage(payload),
    onSuccess: async (created) => {
      setScenario((current) => ({ ...current, targetPackage: packageToBinding(created) }))
      setPastedPayload(null)
      setPackageDialog({ open: false })
      setNotice(`Paquete "${created.name}" creado y vinculado al escenario.`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.packages.all }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'system'] }),
      ])
      onRefreshSnapshot?.()
    },
  })

  const availablePackages = packagesQuery.data?.content ?? []
  const selectedCatalogPkg = availablePackages.find((item) => item.id === scenario.targetPackage?.id)
  const activeRun = runs.find((run) => run.id === activeRunId) ?? null
  const profilePoints = buildScenarioProfile(scenario, activeRun)

  const applyPastedString = (raw: string) => {
    setErrorMsg(null)
    const result = parsePastedPayload(raw)
    if (result.kind === 'error') {
      setErrorMsg(result.message)
      return
    }
    if (result.kind === 'scenario') {
      setScenario(result.scenario)
      setPastedPayload(null)
      setNotice(result.message)
      setPasteOpen(false)
      return
    }
    if (result.kind === 'package') {
      setScenario((current) => ({ ...current, targetPackage: result.pkg }))
      setPastedPayload(result.payload ?? null)
      setNotice(result.message)
      setPasteOpen(false)
      return
    }
    if (result.kind === 'steps') {
      setScenario((current) => ({ ...current, presetId: 'custom', steps: [...current.steps, ...result.steps] }))
      setNotice(result.message)
      setPasteOpen(false)
      return
    }
    setRuns((current) => [result.run, ...current].slice(0, 6))
    setActiveRunId(result.run.id)
    setNotice(result.message)
    setPasteOpen(false)
  }

  const onWorkbenchPaste = (event: ClipboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      return
    }
    const text = event.clipboardData?.getData('text/plain')
    if (text && text.trim()) {
      event.preventDefault()
      applyPastedString(text)
    }
  }

  const readClipboardAndApply = async () => {
    setErrorMsg(null)
    try {
      if (!navigator.clipboard?.readText) {
        setPasteOpen(true)
        setErrorMsg('Tu navegador no permite leer el portapapeles automático. Pegalo acá abajo con Ctrl+V.')
        return
      }
      const text = await navigator.clipboard.readText()
      setPasteText(text)
      applyPastedString(text)
    } catch {
      setPasteOpen(true)
      setErrorMsg('No pudimos leer el portapapeles directo. Pegalo en el cuadro y presioná "Aplicar en la gráfica".')
    }
  }

  const copyText = async (text: string, confirmation: string) => {
    setErrorMsg(null)
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard')
      await navigator.clipboard.writeText(text)
      setNotice(confirmation)
    } catch {
      setErrorMsg('No pudimos copiar al portapapeles en este navegador.')
    }
  }

  const selectPreset = (presetId: ScenarioDefinition['presetId']) => {
    setErrorMsg(null)
    setPastedPayload(null)
    setScenario((current) => {
      const next = buildPresetScenario(presetId)
      return { ...next, targetPackage: current.targetPackage }
    })
    setNotice(`Escenario "${presetId}" listo para armar y probar.`)
  }

  const updateStep = (stepId: string, patch: Partial<ScenarioStep>) => {
    setScenario((current) => ({
      ...current,
      steps: current.steps.map((step) => (step.id === stepId ? { ...step, ...patch } : step)),
    }))
  }

  const moveStep = (index: number, delta: -1 | 1) => {
    setScenario((current) => {
      const target = index + delta
      if (target < 0 || target >= current.steps.length) return current
      const next = [...current.steps]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return { ...current, steps: next }
    })
  }

  const duplicateStep = (index: number) => {
    setScenario((current) => {
      const source = current.steps[index]
      if (!source) return current
      const clone = createStep(source.kind, {
        label: source.label,
        concurrency: source.concurrency,
        iterations: source.iterations,
        detail: source.detail,
      })
      const next = [...current.steps]
      next.splice(index + 1, 0, clone)
      return { ...current, steps: next }
    })
  }

  const removeStep = (stepId: string) => {
    setScenario((current) => ({
      ...current,
      steps: current.steps.filter((step) => step.id !== stepId),
    }))
  }

  const addStep = () => {
    setScenario((current) => ({
      ...current,
      steps: [...current.steps, createStep(newStepKind)],
    }))
  }

  const simulateRun = () => {
    setErrorMsg(null)
    const points = buildScenarioProfile(scenario)
    const samples = points.map((pt, idx) => ({
      durationMs: pt.expectedLatencyMs,
      status:
        scenario.presetId === 'last-seat-stress' && idx >= Math.max(1, Math.floor((scenario.seats / Math.max(scenario.buyers, 1)) * points.length))
          ? 400
          : 200,
    }))
    const run = computeRunMetrics(scenario.name, 'simulated', samples, 'Simulación local según VUs y asientos')
    setRuns((current) => [run, ...current].slice(0, 6))
    setActiveRunId(run.id)
    setNotice(`Simulación aplicada en la gráfica (p95 ~${run.p95Ms ?? 0} ms).`)
  }

  const runLiveTest = async () => {
    if (runningLive) return
    setRunningLive(true)
    setErrorMsg(null)
    setNotice(null)
    const samples: { durationMs: number; status: number }[] = []
    const notes: string[] = []
    try {
      for (const step of scenario.steps) {
        const batchSize = Math.min(Math.max(1, step.concurrency), 12)
        if (step.kind === 'catalog-search' || step.kind === 'traffic-spike') {
          const batch = Array.from({ length: batchSize }, async () => {
            const t0 = performance.now()
            try {
              await searchPackages({
                page: 0,
                size: 10,
                ...(scenario.targetPackage?.destinationCode
                  ? { destination: scenario.targetPackage.destinationCode }
                  : {}),
              })
              return { durationMs: performance.now() - t0, status: 200 }
            } catch {
              return { durationMs: performance.now() - t0, status: 500 }
            }
          })
          samples.push(...(await Promise.all(batch)))
        } else if (step.kind === 'verify-stock' || step.kind === 'concurrent-purchase' || step.kind === 'concurrent-cancel') {
          const pkgId = scenario.targetPackage?.id
          if (pkgId) {
            const batch = Array.from({ length: Math.min(batchSize, 6) }, async () => {
              const t0 = performance.now()
              try {
                await getPackage(pkgId)
                return { durationMs: performance.now() - t0, status: 200 }
              } catch {
                return { durationMs: performance.now() - t0, status: 500 }
              }
            })
            samples.push(...(await Promise.all(batch)))
            if (step.kind !== 'verify-stock') {
              notes.push('Las compras/cancelaciones de estrés requieren usuarios BUYER vía k6.')
            }
          } else {
            const t0 = performance.now()
            try {
              await listFlights()
              samples.push({ durationMs: performance.now() - t0, status: 200 })
            } catch {
              samples.push({ durationMs: performance.now() - t0, status: 500 })
            }
          }
        } else {
          const t0 = performance.now()
          try {
            await searchAdminPackages({ page: 0, size: 5 })
            samples.push({ durationMs: performance.now() - t0, status: 200 })
          } catch {
            samples.push({ durationMs: performance.now() - t0, status: 500 })
          }
        }
      }

      if (samples.length === 0) {
        const t0 = performance.now()
        await searchPackages({ page: 0, size: 10 })
        samples.push({ durationMs: performance.now() - t0, status: 200 })
      }

      const run = computeRunMetrics(
        scenario.name,
        'live',
        samples,
        notes[0] ?? 'Ejecutado en vivo contra la API del backend',
      )
      setRuns((current) => [run, ...current].slice(0, 6))
      setActiveRunId(run.id)
      setNotice(`Prueba en vivo finalizada: ${run.totalRequests} requests · p95 ${run.p95Ms ?? 0} ms.`)
      onRefreshSnapshot?.()
    } catch (error) {
      setErrorMsg(getApiErrorMessage(error) ?? 'No pudimos completar la prueba en vivo.')
    } finally {
      setRunningLive(false)
    }
  }

  return (
    <section
      className="admin-ops__panel admin-ops__span scenario-wb"
      aria-labelledby="scenario-workbench-title"
      data-testid="scenario-workbench"
      onPaste={onWorkbenchPaste}
    >
      <header className="scenario-wb__head">
        <div className="scenario-wb__head-copy">
          <p className="admin-ops__kicker">Laboratorio y gráfica</p>
          <h2 id="scenario-workbench-title">Armador de escenarios y pruebas</h2>
          <p>
            Armá pasos, vinculá o creá paquetes, simulá o ejecutá contra el backend, o pegá directo (Ctrl+V) un
            escenario JSON, un paquete o la salida de k6 para verlo en la gráfica.
          </p>
        </div>
        <div className="scenario-wb__head-actions">
          <Button type="button" variant="ghost" onClick={() => setPasteOpen((open) => !open)}>
            <ClipboardIcon size={14} />
            {pasteOpen ? 'Ocultar pegado' : 'Pegar escenario / prueba'}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setPackageDialog({ open: true })}>
            <PlusIcon size={14} />
            Crear paquete aquí
          </Button>
          <Button type="button" variant="ghost" onClick={simulateRun}>
            <SparklesIcon size={14} />
            Simular en gráfica
          </Button>
          <Button type="button" loading={runningLive} onClick={() => void runLiveTest()}>
            <PlayIcon size={13} />
            Ejecutar prueba en vivo
          </Button>
        </div>
      </header>

      <div className="scenario-wb__presets" role="group" aria-label="Plantillas de escenarios">
        {SCENARIO_PRESETS.map((preset) => (
          <button
            key={preset.presetId}
            type="button"
            className={
              scenario.presetId === preset.presetId
                ? 'scenario-wb__preset scenario-wb__preset--active'
                : 'scenario-wb__preset'
            }
            onClick={() => selectPreset(preset.presetId)}
          >
            <span>{preset.title}</span>
            <small>{preset.badge}</small>
          </button>
        ))}
      </div>

      {notice ? (
        <p className="admin-notice" role="status">
          {notice}
        </p>
      ) : null}
      {errorMsg ? (
        <p className="package-form__error" role="alert">
          {errorMsg}
        </p>
      ) : null}

      {pasteOpen ? (
        <div className="scenario-wb__paste-box" data-testid="scenario-paste-box">
          <label htmlFor="scenario-paste-input">
            <strong>Pegar JSON de escenario, paquete, comando k6 o resultados</strong>
          </label>
          <textarea
            id="scenario-paste-input"
            value={pasteText}
            onChange={(event) => setPasteText(event.target.value)}
            placeholder="Pegá acá un JSON de escenario, un paquete de la API, `k6 run ...` o la salida de k6..."
          />
          <div className="page__actions">
            <Button type="button" onClick={() => applyPastedString(pasteText)}>
              Aplicar en la gráfica
            </Button>
            <Button type="button" variant="ghost" onClick={() => void readClipboardAndApply()}>
              Leer portapapeles
            </Button>
            <Button type="button" variant="ghost" onClick={() => setPasteText(SAMPLE_K6_PASTE)}>
              Cargar ejemplo k6
            </Button>
          </div>
        </div>
      ) : null}

      <ScenarioGraph scenario={scenario} points={profilePoints} activeRun={activeRun} />

      {runs.length > 0 ? (
        <div className="scenario-wb__runs" aria-label="Corridas en gráfica">
          {runs.map((run) => (
            <button
              key={run.id}
              type="button"
              className={
                run.id === activeRun?.id
                  ? 'scenario-wb__run-chip scenario-wb__run-chip--active'
                  : 'scenario-wb__run-chip'
              }
              onClick={() => setActiveRunId(run.id)}
            >
              <span>{run.scenarioName}</span>
              <span>· {run.p95Ms !== null ? `p95 ${formatMetric(run.p95Ms)} ms` : `${run.totalRequests} req`}</span>
              <span>· {run.source === 'pasted' ? 'Pegado' : run.source === 'live' ? 'En vivo' : 'Simulado'}</span>
            </button>
          ))}
        </div>
      ) : null}

      {activeRun ? (
        <dl className="admin-ops__stats" aria-label="Resumen de la corrida seleccionada">
          <div>
            <dt>Requests</dt>
            <dd>{formatMetric(activeRun.totalRequests)}</dd>
          </div>
          <div>
            <dt>Exitosas</dt>
            <dd>{formatMetric(activeRun.succeeded)}</dd>
          </div>
          <div>
            <dt>Rechazadas (4xx)</dt>
            <dd>{formatMetric(activeRun.rejected)}</dd>
          </div>
          <div>
            <dt>p95 medido</dt>
            <dd>
              {activeRun.p95Ms === null ? '—' : `${formatMetric(activeRun.p95Ms)} ms`}
              <small>{activeRun.note ?? ''}</small>
            </dd>
          </div>
        </dl>
      ) : null}

      <div className="scenario-wb__grid">
        <div className="scenario-wb__card">
          <h3>Parámetros del escenario</h3>
          <div className="scenario-wb__params">
            <Input
              label="Nombre del escenario"
              value={scenario.name}
              onChange={(event) => setScenario((c) => ({ ...c, name: event.target.value }))}
            />
            <Input
              label="VUs base"
              type="number"
              min={1}
              value={scenario.vus}
              onChange={(event) =>
                setScenario((c) => ({ ...c, vus: Math.max(1, Number(event.target.value) || 1) }))
              }
            />
            <Input
              label="Pico VUs"
              type="number"
              min={1}
              value={scenario.peakVus}
              onChange={(event) =>
                setScenario((c) => ({ ...c, peakVus: Math.max(1, Number(event.target.value) || 1) }))
              }
            />
            <Input
              label="Lugares"
              type="number"
              min={1}
              value={scenario.seats}
              onChange={(event) =>
                setScenario((c) => ({ ...c, seats: Math.max(1, Number(event.target.value) || 1) }))
              }
            />
            <Input
              label="Compradores"
              type="number"
              min={1}
              value={scenario.buyers}
              onChange={(event) =>
                setScenario((c) => ({ ...c, buyers: Math.max(1, Number(event.target.value) || 1) }))
              }
            />
            <Input
              label="Duración (s)"
              type="number"
              min={5}
              value={scenario.durationSec}
              onChange={(event) =>
                setScenario((c) => ({ ...c, durationSec: Math.max(5, Number(event.target.value) || 5) }))
              }
            />
            <Input
              label="Umbral p95 (ms)"
              type="number"
              min={50}
              value={scenario.thresholdP95Ms}
              onChange={(event) =>
                setScenario((c) => ({ ...c, thresholdP95Ms: Math.max(50, Number(event.target.value) || 50) }))
              }
            />
          </div>
        </div>

        <div className="scenario-wb__card">
          <h3>Paquete para la prueba</h3>
          <Select
            label="Paquete vinculado"
            value={scenario.targetPackage?.id ? String(scenario.targetPackage.id) : ''}
            onChange={(event) => {
              const id = Number(event.target.value)
              const found = availablePackages.find((item) => item.id === id)
              setScenario((current) => ({
                ...current,
                targetPackage: found ? packageToBinding(found) : null,
              }))
              setPastedPayload(null)
            }}
          >
            <option value="">Elegí un paquete existente (opcional)</option>
            {availablePackages.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.origin.code} → {item.destination.code} · USD {item.price})
              </option>
            ))}
          </Select>

          {scenario.targetPackage ? (
            <div className="scenario-wb__pkg-summary">
              <div>
                <strong>{scenario.targetPackage.name}</strong>
                {scenario.targetPackage.originCode && scenario.targetPackage.destinationCode ? (
                  <span>
                    {' '}
                    · {scenario.targetPackage.originCode} → {scenario.targetPackage.destinationCode}
                  </span>
                ) : null}
                {scenario.targetPackage.price != null ? <span> · USD {scenario.targetPackage.price}</span> : null}
              </div>
              <div className="page__actions">
                <button
                  type="button"
                  className="scenario-wb__mini-btn"
                  onClick={() =>
                    void copyText(
                      JSON.stringify(selectedCatalogPkg ?? scenario.targetPackage, null, 2),
                      'JSON del paquete copiado.',
                    )
                  }
                >
                  Copiar paquete
                </button>
                {selectedCatalogPkg ? (
                  <button
                    type="button"
                    className="scenario-wb__mini-btn"
                    onClick={() => setPackageDialog({ open: true, preset: selectedCatalogPkg })}
                  >
                    Duplicar paquete
                  </button>
                ) : null}
                {pastedPayload ? (
                  <Button
                    type="button"
                    loading={createPkgMutation.isPending}
                    onClick={() => createPkgMutation.mutate(pastedPayload)}
                  >
                    Guardar paquete pegado
                  </Button>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="admin-ops__empty">
              Podés elegir un paquete, pegar su JSON o crear uno nuevo directamente desde acá.
            </p>
          )}
        </div>
      </div>

      <div className="scenario-wb__card">
        <h3>Pasos armados ({scenario.steps.length})</h3>
        <ol className="scenario-wb__steps" aria-label="Pasos del escenario">
          {scenario.steps.map((step, index) => (
            <li key={step.id} className="scenario-wb__step">
              <div className="scenario-wb__step-top">
                <span className="scenario-wb__step-index">{index + 1}</span>
                <strong>{STEP_LABELS[step.kind]}</strong>
              </div>
              <div className="scenario-wb__step-controls">
                <Input
                  label="Concurrencia"
                  type="number"
                  min={1}
                  value={step.concurrency}
                  onChange={(event) =>
                    updateStep(step.id, { concurrency: Math.max(1, Number(event.target.value) || 1) })
                  }
                />
                <Input
                  label="Iteraciones"
                  type="number"
                  min={1}
                  value={step.iterations}
                  onChange={(event) =>
                    updateStep(step.id, { iterations: Math.max(1, Number(event.target.value) || 1) })
                  }
                />
              </div>
              <div className="scenario-wb__step-actions">
                <button
                  type="button"
                  className="scenario-wb__mini-btn"
                  disabled={index === 0}
                  onClick={() => moveStep(index, -1)}
                  aria-label={`Subir paso ${index + 1}`}
                >
                  <ArrowUpIcon size={12} />
                </button>
                <button
                  type="button"
                  className="scenario-wb__mini-btn"
                  disabled={index === scenario.steps.length - 1}
                  onClick={() => moveStep(index, 1)}
                  aria-label={`Bajar paso ${index + 1}`}
                >
                  <ArrowDownIcon size={12} />
                </button>
                <button
                  type="button"
                  className="scenario-wb__mini-btn"
                  onClick={() => {
                    setStepClipboard(step)
                    setNotice(`Paso "${STEP_LABELS[step.kind]}" copiado.`)
                  }}
                >
                  <CopyIcon size={12} />
                  <span>Copiar</span>
                </button>
                <button
                  type="button"
                  className="scenario-wb__mini-btn"
                  onClick={() => duplicateStep(index)}
                >
                  <PlusIcon size={12} />
                  <span>Duplicar</span>
                </button>
                <button
                  type="button"
                  className="scenario-wb__mini-btn"
                  disabled={scenario.steps.length <= 1}
                  onClick={() => removeStep(step.id)}
                >
                  <TrashIcon size={12} />
                  <span>Quitar</span>
                </button>
              </div>
            </li>
          ))}
        </ol>

        <div className="scenario-wb__add-step">
          <Select
            label="Nuevo paso"
            value={newStepKind}
            onChange={(event) => setNewStepKind(event.target.value as ScenarioStepKind)}
          >
            {Object.entries(STEP_LABELS).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </Select>
          <Button type="button" variant="ghost" onClick={addStep}>
            Agregar paso
          </Button>
          {stepClipboard ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                const pasted = createStep(stepClipboard.kind, {
                  label: stepClipboard.label,
                  concurrency: stepClipboard.concurrency,
                  iterations: stepClipboard.iterations,
                  detail: stepClipboard.detail,
                })
                setScenario((current) => ({ ...current, steps: [...current.steps, pasted] }))
                setNotice(`Paso "${STEP_LABELS[pasted.kind]}" pegado al final.`)
              }}
            >
              Pegar paso copiado
            </Button>
          ) : null}
        </div>
      </div>

      <div className="scenario-wb__cmd">
        <code>{buildK6Command(scenario)}</code>
        <div className="page__actions">
          <Button
            type="button"
            variant="ghost"
            onClick={() => void copyText(buildK6Command(scenario), 'Comando k6 copiado.')}
          >
            Copiar comando k6
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void copyText(serializeScenario(scenario), 'JSON del escenario copiado.')}
          >
            Copiar JSON escenario
          </Button>
        </div>
      </div>

      {packageDialog.open ? (
        <FormDialog
          title={packageDialog.preset ? 'Duplicar paquete para el escenario' : 'Crear paquete para el escenario'}
          busy={createPkgMutation.isPending}
          onClose={() => setPackageDialog({ open: false })}
        >
          {agenciesQuery.data ? (
            <PackageForm
              title={packageDialog.preset ? 'Duplicar paquete' : 'Nuevo paquete'}
              submitLabel="Crear paquete"
              submitting={createPkgMutation.isPending}
              serverError={
                createPkgMutation.isError
                  ? (getApiErrorMessage(createPkgMutation.error) ?? 'No pudimos crear el paquete.')
                  : null
              }
              agencies={agenciesQuery.data}
              presetPackage={packageDialog.preset}
              onSubmit={(payload) => createPkgMutation.mutateAsync(payload)}
              onCancel={() => setPackageDialog({ open: false })}
            />
          ) : agenciesQuery.isError ? (
            <EmptyState
              tone="error"
              title="No pudimos cargar las agencias"
              message={getApiErrorMessage(agenciesQuery.error) ?? 'Intentá de nuevo para poder crear el paquete.'}
              action={
                <Button type="button" onClick={() => void agenciesQuery.refetch()}>
                  Reintentar
                </Button>
              }
            />
          ) : (
            <ListSkeleton variant="rows" count={3} label="Cargando agencias para armar el paquete" />
          )}
        </FormDialog>
      ) : null}
    </section>
  )
}
