import type { TravelPackage, TravelPackagePayload } from '../../../api/packages'

export type ScenarioPresetId =
  | 'last-seat-stress'
  | 'purchase-throughput'
  | 'cancel-rebuy'
  | 'double-cancel'
  | 'catalog-load'
  | 'login-load'
  | 'catalog-spike'
  | 'custom'

export type ScenarioStepKind =
  | 'catalog-search'
  | 'create-package'
  | 'concurrent-purchase'
  | 'concurrent-cancel'
  | 'verify-stock'
  | 'traffic-spike'

export interface ScenarioStep {
  id: string
  kind: ScenarioStepKind
  label: string
  concurrency: number
  iterations: number
  detail: string
}

export interface ScenarioPackageBinding {
  id?: number
  name: string
  originCode?: string
  destinationCode?: string
  price?: number
  seats?: number
  agencyId?: number
  hotelId?: number
  outboundFlightId?: number
  returnFlightId?: number
}

export interface ScenarioDefinition {
  id: string
  presetId: ScenarioPresetId
  name: string
  summary: string
  vus: number
  peakVus: number
  seats: number
  buyers: number
  durationSec: number
  thresholdP95Ms: number
  targetPackage: ScenarioPackageBinding | null
  steps: ScenarioStep[]
}

export interface ScenarioProfilePoint {
  index: number
  label: string
  vus: number
  phase: string
  expectedLatencyMs: number
  measuredLatencyMs: number | null
}

export interface ScenarioRunResult {
  id: string
  source: 'live' | 'pasted' | 'simulated'
  scenarioName: string
  at: string
  totalRequests: number
  succeeded: number
  rejected: number
  cancelled: number
  errors: number
  p50Ms: number | null
  p95Ms: number | null
  checksPercent: number | null
  samplesMs: number[]
  note?: string
}

export const STEP_LABELS: Record<ScenarioStepKind, string> = {
  'catalog-search': 'Buscar catálogo (GET /packages)',
  'create-package': 'Armar paquete y vuelos',
  'concurrent-purchase': 'Compras simultáneas (POST /purchases)',
  'concurrent-cancel': 'Cancelaciones simultáneas (DELETE /purchases)',
  'verify-stock': 'Verificar asientos en vuelos',
  'traffic-spike': 'Pico de usuarios (ramping-vus)',
}

const STEP_DEFAULTS: Record<ScenarioStepKind, Omit<ScenarioStep, 'id'>> = {
  'catalog-search': {
    kind: 'catalog-search',
    label: STEP_LABELS['catalog-search'],
    concurrency: 10,
    iterations: 20,
    detail: 'Consultas con filtros y ordenamiento sobre el catálogo.',
  },
  'create-package': {
    kind: 'create-package',
    label: STEP_LABELS['create-package'],
    concurrency: 1,
    iterations: 1,
    detail: 'Prepara vuelos de ida/vuelta y publica el paquete.',
  },
  'concurrent-purchase': {
    kind: 'concurrent-purchase',
    label: STEP_LABELS['concurrent-purchase'],
    concurrency: 12,
    iterations: 12,
    detail: 'Dispara compras en paralelo para validar lock pesimista y stock.',
  },
  'concurrent-cancel': {
    kind: 'concurrent-cancel',
    label: STEP_LABELS['concurrent-cancel'],
    concurrency: 10,
    iterations: 10,
    detail: 'Una cancelación responde 204 y las repetidas 400.',
  },
  'verify-stock': {
    kind: 'verify-stock',
    label: STEP_LABELS['verify-stock'],
    concurrency: 2,
    iterations: 2,
    detail: 'Confirma disponibilidad final de ida y vuelta.',
  },
  'traffic-spike': {
    kind: 'traffic-spike',
    label: STEP_LABELS['traffic-spike'],
    concurrency: 25,
    iterations: 50,
    detail: 'Sube VUs al pico configurado y vuelve a la línea base.',
  },
}

let nextStepSeq = 1
export function createStep(kind: ScenarioStepKind, overrides?: Partial<Omit<ScenarioStep, 'id' | 'kind'>>): ScenarioStep {
  const base = STEP_DEFAULTS[kind]
  const id = `step-${kind}-${nextStepSeq++}`
  return {
    ...base,
    id,
    ...overrides,
  }
}

export const SCENARIO_PRESETS: ReadonlyArray<{
  presetId: ScenarioPresetId
  title: string
  badge: string
  build: () => ScenarioDefinition
}> = [
  {
    presetId: 'last-seat-stress',
    title: 'last-seat-stress',
    badge: 'Lock último asiento',
    build: () => ({
      id: 'preset-last-seat-stress',
      presetId: 'last-seat-stress',
      name: 'last-seat-stress',
      summary: 'Compradores simultáneos compiten por pocos asientos sin sobreventa.',
      vus: 12,
      peakVus: 30,
      seats: 5,
      buyers: 12,
      durationSec: 30,
      thresholdP95Ms: 1000,
      targetPackage: null,
      steps: [
        createStep('create-package', { concurrency: 1, iterations: 1 }),
        createStep('concurrent-purchase', { concurrency: 12, iterations: 12 }),
        createStep('verify-stock', { concurrency: 2, iterations: 2 }),
      ],
    }),
  },
  {
    presetId: 'purchase-throughput',
    title: 'purchase-throughput',
    badge: 'Cola con lugar',
    build: () => ({
      id: 'preset-purchase-throughput',
      presetId: 'purchase-throughput',
      name: 'purchase-throughput',
      summary: 'Todas las compras entran cuando hay asientos suficientes.',
      vus: 6,
      peakVus: 10,
      seats: 8,
      buyers: 6,
      durationSec: 30,
      thresholdP95Ms: 800,
      targetPackage: null,
      steps: [
        createStep('create-package', { concurrency: 1, iterations: 1 }),
        createStep('concurrent-purchase', { concurrency: 6, iterations: 6 }),
        createStep('verify-stock', { concurrency: 2, iterations: 2 }),
      ],
    }),
  },
  {
    presetId: 'cancel-rebuy',
    title: 'cancel-rebuy',
    badge: 'Liberar y recomprar',
    build: () => ({
      id: 'preset-cancel-rebuy',
      presetId: 'cancel-rebuy',
      name: 'cancel-rebuy',
      summary: 'Cancelaciones y nuevas compras en el mismo instante.',
      vus: 10,
      peakVus: 10,
      seats: 5,
      buyers: 10,
      durationSec: 30,
      thresholdP95Ms: 900,
      targetPackage: null,
      steps: [
        createStep('concurrent-cancel', { concurrency: 5, iterations: 5 }),
        createStep('concurrent-purchase', { concurrency: 5, iterations: 5 }),
        createStep('verify-stock', { concurrency: 2, iterations: 2 }),
      ],
    }),
  },
  {
    presetId: 'double-cancel',
    title: 'double-cancel',
    badge: 'Idempotencia 204/400',
    build: () => ({
      id: 'preset-double-cancel',
      presetId: 'double-cancel',
      name: 'double-cancel',
      summary: '20 cancelaciones sobre la misma compra devuelven 1 solo asiento.',
      vus: 20,
      peakVus: 20,
      seats: 1,
      buyers: 1,
      durationSec: 20,
      thresholdP95Ms: 600,
      targetPackage: null,
      steps: [
        createStep('concurrent-cancel', { concurrency: 20, iterations: 20 }),
        createStep('verify-stock', { concurrency: 1, iterations: 1 }),
      ],
    }),
  },
  {
    presetId: 'catalog-load',
    title: 'catalog-load',
    badge: 'Búsqueda sostenida',
    build: () => ({
      id: 'preset-catalog-load',
      presetId: 'catalog-load',
      name: 'catalog-load',
      summary: 'Carga sostenida sobre GET /packages con filtros, paginación y orden.',
      vus: 20,
      peakVus: 20,
      seats: 10,
      buyers: 20,
      durationSec: 120,
      thresholdP95Ms: 1000,
      targetPackage: null,
      steps: [
        createStep('catalog-search', { concurrency: 20, iterations: 40 }),
      ],
    }),
  },
  {
    presetId: 'login-load',
    title: 'login-load',
    badge: 'BCrypt / Auth',
    build: () => ({
      id: 'preset-login-load',
      presetId: 'login-load',
      name: 'login-load',
      summary: 'Inicio de sesión sostenido para medir costo de hashing sin saturación.',
      vus: 10,
      peakVus: 10,
      seats: 10,
      buyers: 10,
      durationSec: 60,
      thresholdP95Ms: 1500,
      targetPackage: null,
      steps: [
        createStep('catalog-search', { label: 'Login + catálogo inicial', concurrency: 10, iterations: 20 }),
      ],
    }),
  },
  {
    presetId: 'catalog-spike',
    title: 'catalog-spike',
    badge: 'Pico 5 → 50 VUs',
    build: () => ({
      id: 'preset-catalog-spike',
      presetId: 'catalog-spike',
      name: 'catalog-spike',
      summary: 'Rampa brusca de 5 a 50 VUs y vuelta a la base.',
      vus: 5,
      peakVus: 50,
      seats: 10,
      buyers: 50,
      durationSec: 160,
      thresholdP95Ms: 1000,
      targetPackage: null,
      steps: [
        createStep('catalog-search', { label: 'Línea base (5 VUs)', concurrency: 5, iterations: 10 }),
        createStep('traffic-spike', { concurrency: 50, iterations: 50 }),
        createStep('catalog-search', { label: 'Enfriamiento (5 VUs)', concurrency: 5, iterations: 10 }),
      ],
    }),
  },
  {
    presetId: 'custom',
    title: 'Escenario propio',
    badge: 'Personalizado',
    build: () => ({
      id: 'preset-custom',
      presetId: 'custom',
      name: 'Escenario propio',
      summary: 'Armá tu propia secuencia combinando búsqueda, paquete, compras y verificaciones.',
      vus: 8,
      peakVus: 16,
      seats: 4,
      buyers: 8,
      durationSec: 30,
      thresholdP95Ms: 800,
      targetPackage: null,
      steps: [
        createStep('catalog-search', { concurrency: 4, iterations: 8 }),
        createStep('concurrent-purchase', { concurrency: 8, iterations: 8 }),
      ],
    }),
  },
]

export function buildPresetScenario(presetId: ScenarioPresetId): ScenarioDefinition {
  const found = SCENARIO_PRESETS.find((item) => item.presetId === presetId)
  return (found ?? SCENARIO_PRESETS[0]).build()
}

export function packageToBinding(pkg: TravelPackage): ScenarioPackageBinding {
  return {
    id: pkg.id,
    name: pkg.name,
    originCode: pkg.origin.code,
    destinationCode: pkg.destination.code,
    price: pkg.price,
    agencyId: pkg.agency.id,
    hotelId: pkg.hotel.id,
    outboundFlightId: pkg.outboundFlightId,
    returnFlightId: pkg.returnFlightId,
  }
}

export function buildScenarioProfile(
  scenario: ScenarioDefinition,
  activeRun?: ScenarioRunResult | null,
): ScenarioProfilePoint[] {
  const steps = scenario.steps.length > 0 ? scenario.steps : [createStep('catalog-search')]
  const samples = activeRun?.samplesMs ?? []
  const baseVus = Math.max(1, scenario.vus)
  const peakVus = Math.max(baseVus, scenario.peakVus)
  const points: ScenarioProfilePoint[] = []
  const totalSlots = Math.max(8, steps.length * 3)

  for (let i = 0; i < totalSlots; i += 1) {
    const progress = totalSlots === 1 ? 0 : i / (totalSlots - 1)
    const stepIndex = Math.min(steps.length - 1, Math.floor(progress * steps.length))
    const step = steps[stepIndex]

    let vusAtPoint = Math.max(1, step.concurrency)
    if (scenario.presetId === 'catalog-spike' || step.kind === 'traffic-spike') {
      const bell = Math.sin(progress * Math.PI)
      vusAtPoint = Math.round(baseVus + (peakVus - baseVus) * bell)
    } else if (i === 0) {
      vusAtPoint = Math.max(1, Math.round(step.concurrency * 0.5))
    } else if (i === totalSlots - 1) {
      vusAtPoint = Math.max(1, Math.round(step.concurrency * 0.7))
    }

    const contentionFactor =
      step.kind === 'concurrent-purchase' || step.kind === 'concurrent-cancel'
        ? 1 + vusAtPoint / Math.max(1, scenario.seats * 2)
        : 0.5 + vusAtPoint / 40
    const expectedLatencyMs = Math.round(
      Math.min(scenario.thresholdP95Ms * 1.15, 70 + contentionFactor * 95),
    )

    let measuredLatencyMs: number | null = null
    if (samples.length > 0) {
      const sampleIdx = Math.min(samples.length - 1, Math.floor(progress * samples.length))
      measuredLatencyMs = Math.round(samples[sampleIdx])
    } else if (activeRun?.p95Ms != null) {
      const p50 = activeRun.p50Ms ?? activeRun.p95Ms * 0.55
      const wave = 0.8 + 0.35 * Math.sin(progress * Math.PI)
      measuredLatencyMs = Math.round(p50 + (activeRun.p95Ms - p50) * Math.min(1, wave - 0.15))
    }

    const sec = Math.round(progress * Math.max(1, scenario.durationSec))
    points.push({
      index: i,
      label: `${sec}s`,
      vus: vusAtPoint,
      phase: step.label.split('(')[0].trim(),
      expectedLatencyMs,
      measuredLatencyMs,
    })
  }
  return points
}

export function buildK6Command(scenario: ScenarioDefinition): string {
  const scriptName = scenario.presetId === 'custom' ? 'last-seat-stress' : scenario.presetId
  const envs: string[] = []
  if (scriptName === 'catalog-load' || scriptName === 'login-load') {
    envs.push(`-e VUS=${scenario.vus}`, `-e DURATION=${scenario.durationSec}s`)
  } else if (scriptName === 'catalog-spike') {
    const timeScale = Math.max(0.1, Number((scenario.durationSec / 160).toFixed(2)))
    envs.push(
      `-e BASE_VUS=${scenario.vus}`,
      `-e PEAK_VUS=${scenario.peakVus}`,
      `-e TIME_SCALE=${timeScale}`,
    )
  } else if (scriptName === 'double-cancel') {
    envs.push(`-e ATTEMPTS=${Math.max(2, scenario.vus)}`)
  } else {
    envs.push(`-e BUYERS=${scenario.buyers}`, `-e SEATS=${scenario.seats}`)
  }
  return `k6 run ${envs.join(' ')} load-tests/${scriptName}.js`
}

export function serializeScenario(scenario: ScenarioDefinition): string {
  return JSON.stringify(
    {
      name: scenario.name,
      presetId: scenario.presetId,
      summary: scenario.summary,
      vus: scenario.vus,
      peakVus: scenario.peakVus,
      seats: scenario.seats,
      buyers: scenario.buyers,
      durationSec: scenario.durationSec,
      thresholdP95Ms: scenario.thresholdP95Ms,
      targetPackage: scenario.targetPackage,
      steps: scenario.steps,
    },
    null,
    2,
  )
}

export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return Math.round(sorted[idx] * 10) / 10
}

export function computeRunMetrics(
  scenarioName: string,
  source: ScenarioRunResult['source'],
  samples: { durationMs: number; status: number }[],
  note?: string,
): ScenarioRunResult {
  const durations = samples.map((s) => s.durationMs)
  let succeeded = 0
  let rejected = 0
  let cancelled = 0
  let errors = 0
  for (const sample of samples) {
    if (sample.status === 204) {
      cancelled += 1
      succeeded += 1
    } else if (sample.status >= 200 && sample.status < 300) {
      succeeded += 1
    } else if (sample.status >= 400 && sample.status < 500) {
      rejected += 1
    } else {
      errors += 1
    }
  }
  const totalRequests = samples.length
  const checksPercent =
    totalRequests === 0 ? null : Math.round(((totalRequests - errors) / totalRequests) * 1000) / 10
  return {
    id: `run-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    source,
    scenarioName,
    at: new Date().toISOString(),
    totalRequests,
    succeeded,
    rejected,
    cancelled,
    errors,
    p50Ms: percentile(durations, 50),
    p95Ms: percentile(durations, 95),
    checksPercent,
    samplesMs: durations,
    note,
  }
}

export type ParsedPasteResult =
  | { kind: 'scenario'; scenario: ScenarioDefinition; message: string }
  | { kind: 'package'; pkg: ScenarioPackageBinding; payload?: TravelPackagePayload; message: string }
  | { kind: 'run'; run: ScenarioRunResult; message: string }
  | { kind: 'steps'; steps: ScenarioStep[]; message: string }
  | { kind: 'error'; message: string }

function parseDurationMs(raw: string | undefined): number | null {
  if (!raw) return null
  const match = /^([\d.,]+)\s*(ms|s|m)?$/i.exec(raw.trim())
  if (!match) return null
  const num = Number(match[1].replace(',', '.'))
  if (!Number.isFinite(num)) return null
  const unit = (match[2] ?? 'ms').toLowerCase()
  if (unit === 's') return Math.round(num * 1000 * 10) / 10
  if (unit === 'm') return Math.round(num * 60_000 * 10) / 10
  return Math.round(num * 10) / 10
}

function asPositiveInt(value: unknown, fallback: number): number {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? Math.round(num) : fallback
}

function parseK6Command(text: string): ParsedPasteResult | null {
  const scriptMatch = /(?:load-tests\/)?(last-seat-stress|purchase-throughput|cancel-rebuy|double-cancel|catalog-load|login-load|catalog-spike)(?:\.js)?/i.exec(
    text,
  )
  if (!scriptMatch && !text.trim().startsWith('k6 ') && !text.includes('npm run test:stress')) {
    return null
  }
  const presetId = (scriptMatch?.[1]?.toLowerCase() as ScenarioPresetId | undefined) ?? 'last-seat-stress'
  const base = buildPresetScenario(presetId)
  const envMatches = [...text.matchAll(/(?:-e|--env)\s+([A-Z0-9_]+)=([^\s]+)/gi)]
  for (const [, keyRaw, valRaw] of envMatches) {
    const key = keyRaw.toUpperCase()
    const val = valRaw.replace(/["']/g, '')
    if (key === 'VUS') base.vus = asPositiveInt(val, base.vus)
    if (key === 'BASE_VUS') base.vus = asPositiveInt(val, base.vus)
    if (key === 'PEAK_VUS') base.peakVus = asPositiveInt(val, base.peakVus)
    if (key === 'BUYERS') {
      base.buyers = asPositiveInt(val, base.buyers)
      base.vus = base.buyers
    }
    if (key === 'SEATS') base.seats = asPositiveInt(val, base.seats)
    if (key === 'ATTEMPTS') base.vus = asPositiveInt(val, base.vus)
    if (key === 'DURATION') {
      const ms = parseDurationMs(val)
      if (ms !== null) base.durationSec = Math.max(1, Math.round(ms / 1000))
    }
    if (key === 'TIME_SCALE') {
      const scale = Number(val)
      if (Number.isFinite(scale) && scale > 0) base.durationSec = Math.max(5, Math.round(160 * scale))
    }
  }
  return {
    kind: 'scenario',
    scenario: base,
    message: `Escenario "${base.name}" cargado desde comando k6.`,
  }
}

function parseK6OutputText(text: string): ParsedPasteResult | null {
  const hasK6Markers =
    text.includes('http_req_duration') ||
    text.includes('purchases_succeeded') ||
    text.includes('http_reqs') ||
    /p\(95\)\s*=/.test(text)
  if (!hasK6Markers) {
    return null
  }
  const p95Match = /http_req_duration[^\n]*p\(95\)=([^\s,]+)/i.exec(text) ?? /p\(95\)=([^\s,]+)/i.exec(text)
  const medMatch = /http_req_duration[^\n]*(?:med|p\(50\))=([^\s,]+)/i.exec(text)
  const avgMatch = /http_req_duration[^\n]*avg=([^\s,]+)/i.exec(text)
  const reqsMatch = /http_reqs[^\n]*?:\s*([\d.,]+)/i.exec(text)
  const succMatch = /purchases_succeeded[^\n]*?:\s*([\d.,]+)/i.exec(text)
  const rejMatch = /purchases_rejected[^\n]*?:\s*([\d.,]+)/i.exec(text)
  const unexpMatch = /purchases_unexpected[^\n]*?:\s*([\d.,]+)/i.exec(text)
  const checksMatch = /checks[^\n]*?:\s*([\d.,]+)\s*%/i.exec(text)
  const failedMatch = /http_req_failed[^\n]*?:\s*([\d.,]+)\s*%/i.exec(text)

  const p95Ms = parseDurationMs(p95Match?.[1])
  const p50Ms = parseDurationMs(medMatch?.[1] ?? avgMatch?.[1])
  const totalRequests = reqsMatch ? Math.round(Number(reqsMatch[1].replace(',', '.'))) : 0
  const succeeded = succMatch ? Math.round(Number(succMatch[1].replace(',', '.'))) : totalRequests
  const rejected = rejMatch ? Math.round(Number(rejMatch[1].replace(',', '.'))) : 0
  const failedRate = failedMatch ? Number(failedMatch[1].replace(',', '.')) : 0
  const errors = unexpMatch
    ? Math.round(Number(unexpMatch[1].replace(',', '.')))
    : Math.round((totalRequests * failedRate) / 100)
  const checksPercent = checksMatch ? Number(checksMatch[1].replace(',', '.')) : null

  if (p95Ms === null && totalRequests === 0 && !succMatch) {
    return null
  }

  const baseMid = p50Ms ?? (p95Ms ? p95Ms * 0.55 : 120)
  const top = p95Ms ?? baseMid * 1.6
  const samplesMs = [0.65, 0.85, 1.0, 1.15, 1.35, 1.0, 0.9, 0.78].map((factor, idx) =>
    idx === 4 ? top : Math.round(baseMid * factor),
  )

  return {
    kind: 'run',
    run: {
      id: `pasted-${Date.now()}`,
      source: 'pasted',
      scenarioName: 'Salida k6 pegada',
      at: new Date().toISOString(),
      totalRequests: Math.max(totalRequests, succeeded + rejected + errors),
      succeeded,
      rejected,
      cancelled: 0,
      errors,
      p50Ms,
      p95Ms,
      checksPercent,
      samplesMs,
      note: 'Importado desde salida de texto k6',
    },
    message: `Resultado k6 graficado (${p95Ms !== null ? `p95 ${p95Ms} ms` : `${totalRequests} requests`}).`,
  }
}

function parseJsonObject(parsed: Record<string, unknown>): ParsedPasteResult {
  // 1. k6 JSON summary export
  if (parsed.metrics && typeof parsed.metrics === 'object') {
    const metrics = parsed.metrics as Record<string, { values?: Record<string, number> }>
    const dur = metrics.http_req_duration?.values
    const p95Ms = dur?.['p(95)'] != null ? Math.round(dur['p(95)'] * 10) / 10 : null
    const p50Ms = dur?.med != null ? Math.round(dur.med * 10) / 10 : dur?.avg != null ? Math.round(dur.avg * 10) / 10 : null
    const totalRequests = Math.round(metrics.http_reqs?.values?.count ?? 0)
    const succeeded = Math.round(metrics.purchases_succeeded?.values?.count ?? totalRequests)
    const rejected = Math.round(metrics.purchases_rejected?.values?.count ?? 0)
    const errors = Math.round(metrics.purchases_unexpected?.values?.count ?? 0)
    const checksRate = metrics.checks?.values?.rate
    const checksPercent = checksRate != null ? Math.round(checksRate * 1000) / 10 : null
    const baseMid = p50Ms ?? (p95Ms ? p95Ms * 0.55 : 100)
    const top = p95Ms ?? baseMid * 1.6
    return {
      kind: 'run',
      run: {
        id: `pasted-json-${Date.now()}`,
        source: 'pasted',
        scenarioName: 'Resumen k6 JSON',
        at: new Date().toISOString(),
        totalRequests: Math.max(totalRequests, succeeded + rejected + errors),
        succeeded,
        rejected,
        cancelled: 0,
        errors,
        p50Ms,
        p95Ms,
        checksPercent,
        samplesMs: [0.7, 0.9, 1.0, 1.25, 1.0, 0.85].map((f, i) => (i === 3 ? top : Math.round(baseMid * f))),
        note: 'Importado desde summary JSON de k6',
      },
      message: 'Resumen JSON de k6 cargado en la gráfica.',
    }
  }

  // 2. Package JSON (TravelPackage or TravelPackagePayload)
  if (
    typeof parsed.name === 'string' &&
    (parsed.hotelId != null || (parsed.hotel && typeof parsed.hotel === 'object')) &&
    parsed.price != null
  ) {
    const hotelObj = parsed.hotel as { id?: number; city?: { code?: string } } | undefined
    const originObj = parsed.origin as { code?: string } | undefined
    const destObj = parsed.destination as { code?: string } | undefined
    const agencyObj = parsed.agency as { id?: number } | undefined
    const hotelId = Number(parsed.hotelId ?? hotelObj?.id)
    const outboundFlightId = Number(parsed.outboundFlightId)
    const returnFlightId = Number(parsed.returnFlightId)
    const agencyId = parsed.agencyId != null ? Number(parsed.agencyId) : agencyObj?.id
    const price = Number(parsed.price)

    const pkg: ScenarioPackageBinding = {
      id: typeof parsed.id === 'number' ? parsed.id : undefined,
      name: parsed.name,
      originCode: originObj?.code,
      destinationCode: destObj?.code ?? hotelObj?.city?.code,
      price: Number.isFinite(price) ? price : undefined,
      agencyId: Number.isFinite(agencyId) ? agencyId : undefined,
      hotelId: Number.isFinite(hotelId) ? hotelId : undefined,
      outboundFlightId: Number.isFinite(outboundFlightId) ? outboundFlightId : undefined,
      returnFlightId: Number.isFinite(returnFlightId) ? returnFlightId : undefined,
    }
    const payload =
      Number.isFinite(hotelId) && Number.isFinite(outboundFlightId) && Number.isFinite(returnFlightId) && Number.isFinite(price)
        ? {
            name: parsed.name,
            hotelId,
            outboundFlightId,
            returnFlightId,
            price,
            ...(Number.isFinite(agencyId) ? { agencyId } : {}),
          }
        : undefined
    return {
      kind: 'package',
      pkg,
      payload,
      message: `Paquete "${pkg.name}" pegado y listo para usar en el escenario.`,
    }
  }

  // 3. Scenario JSON
  if (typeof parsed.name === 'string' || Array.isArray(parsed.steps) || parsed.presetId != null) {
    const presetId = (typeof parsed.presetId === 'string' ? parsed.presetId : 'custom') as ScenarioPresetId
    const base = buildPresetScenario(
      SCENARIO_PRESETS.some((item) => item.presetId === presetId) ? presetId : 'custom',
    )
    const steps: ScenarioStep[] = Array.isArray(parsed.steps)
      ? parsed.steps
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          .map((item) => {
            const kind = (typeof item.kind === 'string' && item.kind in STEP_LABELS
              ? item.kind
              : 'catalog-search') as ScenarioStepKind
            return createStep(kind, {
              label: typeof item.label === 'string' ? item.label : STEP_LABELS[kind],
              concurrency: asPositiveInt(item.concurrency, STEP_DEFAULTS[kind].concurrency),
              iterations: asPositiveInt(item.iterations, STEP_DEFAULTS[kind].iterations),
              detail: typeof item.detail === 'string' ? item.detail : STEP_DEFAULTS[kind].detail,
            })
          })
      : base.steps

    const scenario: ScenarioDefinition = {
      ...base,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : base.name,
      summary: typeof parsed.summary === 'string' ? parsed.summary : base.summary,
      vus: asPositiveInt(parsed.vus, base.vus),
      peakVus: asPositiveInt(parsed.peakVus, base.peakVus),
      seats: asPositiveInt(parsed.seats, base.seats),
      buyers: asPositiveInt(parsed.buyers, base.buyers),
      durationSec: asPositiveInt(parsed.durationSec, base.durationSec),
      thresholdP95Ms: asPositiveInt(parsed.thresholdP95Ms, base.thresholdP95Ms),
      targetPackage:
        parsed.targetPackage && typeof parsed.targetPackage === 'object'
          ? (parsed.targetPackage as ScenarioPackageBinding)
          : base.targetPackage,
      steps: steps.length > 0 ? steps : base.steps,
    }
    return {
      kind: 'scenario',
      scenario,
      message: `Escenario "${scenario.name}" armado desde JSON pegado.`,
    }
  }

  return {
    kind: 'error',
    message: 'El JSON pegado no coincide con un escenario, un paquete ni un resumen de k6.',
  }
}

export function parsePastedPayload(rawText: string): ParsedPasteResult {
  const trimmed = rawText.trim()
  if (!trimmed) {
    return { kind: 'error', message: 'Pegá un escenario JSON, un paquete, un comando k6 o resultados de prueba.' }
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown
      if (Array.isArray(parsed)) {
        const steps = parsed
          .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
          .map((item) => {
            const kind = (typeof item.kind === 'string' && item.kind in STEP_LABELS
              ? item.kind
              : 'catalog-search') as ScenarioStepKind
            return createStep(kind, {
              label: typeof item.label === 'string' ? item.label : STEP_LABELS[kind],
              concurrency: asPositiveInt(item.concurrency, STEP_DEFAULTS[kind].concurrency),
              iterations: asPositiveInt(item.iterations, STEP_DEFAULTS[kind].iterations),
            })
          })
        if (steps.length > 0) {
          return { kind: 'steps', steps, message: `${steps.length} pasos pegados al escenario.` }
        }
      } else if (parsed && typeof parsed === 'object') {
        return parseJsonObject(parsed as Record<string, unknown>)
      }
    } catch {
      return { kind: 'error', message: 'El JSON pegado tiene un formato inválido.' }
    }
  }

  const k6Output = parseK6OutputText(trimmed)
  if (k6Output) {
    return k6Output
  }

  const k6Cmd = parseK6Command(trimmed)
  if (k6Cmd) {
    return k6Cmd
  }

  // Fallback: step lines e.g. "concurrent-purchase x10" or "catalog-search"
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const parsedSteps: ScenarioStep[] = []
  for (const line of lines) {
    const match = /^(catalog-search|create-package|concurrent-purchase|concurrent-cancel|verify-stock|traffic-spike)(?:\s*[x*]\s*(\d+))?$/i.exec(
      line,
    )
    if (match) {
      const kind = match[1].toLowerCase() as ScenarioStepKind
      const count = match[2] ? Number(match[2]) : STEP_DEFAULTS[kind].concurrency
      parsedSteps.push(createStep(kind, { concurrency: count, iterations: count }))
    }
  }
  if (parsedSteps.length > 0) {
    return { kind: 'steps', steps: parsedSteps, message: `${parsedSteps.length} pasos pegados al escenario.` }
  }

  return {
    kind: 'error',
    message: 'No reconocimos el formato pegado. Probá con JSON de escenario/paquete, salida de k6 o comando `k6 run`.',
  }
}
