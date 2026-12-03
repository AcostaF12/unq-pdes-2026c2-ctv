import type { CSSProperties, ReactNode } from 'react'
import type {
  AdminConcurrency,
  AdminDomainSnapshot,
  AdminHttpEndpoint,
  AdminHttpTraffic,
  AdminStepTiming,
} from '../../api/admin'
import { formatMillis } from './domainLabels'
import { formatMetric } from './systemLabels'

const P95_SCALE_MS = 1000

const PURCHASE_STEPS = [
  {
    stepKey: 'read',
    title: 'Leer el paquete',
    lane: 'Leer',
    badge: 'Catálogo · Sin lock',
    detail: 'Valida oferta publicada y agencia activa sin bloquear a otros compradores.',
  },
  {
    stepKey: 'seats',
    title: 'Vender ida y vuelta',
    lane: 'Asientos',
    badge: 'Vuelos · Orden min→max ID',
    detail: 'Reserva por ID ascendente con lock en vuelos; si uno falla, compensa el primero.',
  },
  {
    stepKey: 'ticket',
    title: 'Guardar',
    lane: 'Ticket',
    badge: 'Postgres · Lock corto',
    detail: 'Emite la compra con lock corto; si el paquete cambió, devuelve ambos lugares.',
  },
] as const

const CANCEL_STEPS = [
  {
    stepKey: 'check',
    title: 'Quién y cuándo',
    badge: 'Auth · Reglas',
    detail: 'Comprador o admin, antes de que parta la ida.',
  },
  {
    stepKey: 'release',
    title: 'Devolver asientos',
    badge: 'Vuelos · Compensación',
    detail: 'Un 404 de una venta ya devuelta cuenta como liberada.',
  },
  {
    stepKey: 'mark',
    title: 'Marcar cancelada',
    badge: 'Postgres · Idempotente',
    detail: 'Una sola transacción gana. La otra recibe 400.',
  },
] as const

const FLOW_TOPOLOGY = [
  {
    actor: 'Cliente Web',
    action: 'POST /purchases',
    tag: 'JWT · Sesión',
    tone: 'ink',
  },
  {
    actor: 'Backend API',
    action: 'Orquesta y valida',
    tag: 'X-Request-Id',
    tone: 'brand',
  },
  {
    actor: 'Vuelos · DB',
    action: 'Lock min→max ID',
    tag: 'Stock atómico',
    tone: 'ok',
  },
  {
    actor: 'Observabilidad',
    action: 'Zipkin · Kibana',
    tag: 'X-Trace-Id',
    tone: 'gold',
  },
] as const

const STRESS_CASES = [
  {
    name: 'last-seat-stress',
    load: '5 lugares, 12 compradores',
    expects: '5 compras. El resto se rechaza.',
  },
  {
    name: 'purchase-throughput',
    load: '8 lugares, 6 compradores',
    expects: 'Las 6 responden 201.',
  },
  {
    name: 'cancel-rebuy',
    load: '5 lugares',
    expects: 'El stock final coincide con las activas.',
  },
  {
    name: 'double-cancel',
    load: '20 cancelaciones',
    expects: 'Una 204, el resto 400. Un lugar por vuelo.',
  },
] as const

const VM_CASES = [
  {
    name: 'catalog-load',
    load: '20 usuarios, 2 min',
    expects: 'Búsqueda sostenida del catálogo.',
  },
  {
    name: 'login-load',
    load: '10 usuarios, 1 min',
    expects: 'Login sostenido.',
  },
  {
    name: 'last-seat-stress',
    load: '5 lugares, 30 compradores',
    expects: '5 compras. El resto se rechaza.',
  },
  {
    name: 'catalog-spike',
    load: 'de 5 a 50 usuarios',
    expects: 'Pico de unos 3 minutos y vuelta a la base.',
  },
] as const

const DEMO_PACKAGES = [
  { name: 'Nueva York Navidad', seats: '4 y 4' },
  { name: 'Río Playa y Samba', seats: '8 y 12' },
  { name: 'Tokio Neón', seats: '3 y 9' },
  { name: 'Dubái Lujo en el Desierto', seats: '2 y 6' },
] as const

function purchaseEndpoint(http: AdminHttpTraffic | undefined) {
  return http?.endpoints.find((endpoint) => endpoint.method === 'POST' && endpoint.uri === '/purchases')
}

type ReadingTone = 'ok' | 'wait' | 'bad'

function purchaseReading(
  purchase: AdminHttpEndpoint | undefined,
  pending: number | null | undefined,
): { tone: ReadingTone; title: string; body: string } {
  if (pending != null && pending > 0) {
    return {
      tone: 'bad',
      title: 'El pool está en cola',
      body: 'Hay conexiones pendientes. Si ese número se separa de cero, el límite es el pool, no la red.',
    }
  }
  if (!purchase || purchase.p95Millis === null) {
    return {
      tone: 'wait',
      title: 'Todavía no hay una compra medida',
      body: 'El p95 aparece con el primer POST /purchases de este proceso.',
    }
  }
  if (purchase.serverErrors > 0) {
    return {
      tone: 'bad',
      title: 'La compra está devolviendo 5xx',
      body: 'Esos errores no son un sin lugar. Un sin lugar es 400 y no se reintenta.',
    }
  }
  if (purchase.p95Millis >= 500) {
    return {
      tone: 'wait',
      title: 'La compra está lenta',
      body: 'Ida y vuelta se venden a la vez. Por encima de 500 ms suele ser la cola del lock del vuelo.',
    }
  }
  if (purchase.p95Millis >= 200) {
    return {
      tone: 'wait',
      title: 'El tiempo está en las dos ventas',
      body: 'El catálogo no es el cuello. Este p95 es la venta de los dos vuelos, en paralelo, más el insert.',
    }
  }
  return {
    tone: 'ok',
    title: 'La compra está ágil',
    body: 'p95 por debajo de 200 ms. El lock del último asiento puede subirlo si varios piden el mismo vuelo.',
  }
}

const ARC_R = 52
const ARC_LEN = Math.PI * ARC_R

function gaugeTone(millis: number | null): 'ok' | 'wait' | 'bad' | 'empty' {
  if (millis === null) return 'empty'
  if (millis < 200) return 'ok'
  if (millis < 500) return 'wait'
  return 'bad'
}

function LatencyGauge({ millis }: { millis: number | null }) {
  const ratio = millis === null ? 0 : Math.min(millis / P95_SCALE_MS, 1)
  const rest = ARC_LEN * (1 - ratio)
  return (
    <figure className={`ops-arc ops-arc--${gaugeTone(millis)}`}>
      <svg viewBox="0 0 140 88" aria-hidden="true">
        <path className="ops-arc__track" d="M 18 76 A 52 52 0 0 1 122 76" />
        <path
          className="ops-arc__value"
          d="M 18 76 A 52 52 0 0 1 122 76"
          style={{ ['--len' as string]: `${ARC_LEN}`, ['--rest' as string]: `${rest}` }}
        />
      </svg>
      <figcaption>
        <span>0</span>
        <span>500</span>
        <span>1000 ms</span>
      </figcaption>
    </figure>
  )
}

function WeightChart({ millis }: { millis: number | null }) {
  const width = 1000
  const ratio = millis === null ? 0 : Math.min(millis / P95_SCALE_MS, 1)
  const filled = ratio * width
  const label = millis === null ? 'Sin p95 medido, escala de 1 segundo' : `p95 ${Math.round(millis)} ms sobre ${P95_SCALE_MS} ms`
  const tone = gaugeTone(millis)
  return (
    <svg className={`ops-weight ops-weight--${tone}`} viewBox={`0 0 ${width} 78`} role="img" aria-label={label}>
      <rect className="ops-weight__track" x="0" y="16" width={width} height="12" rx="6" />
      <rect className="ops-weight__fill" x="0" y="16" width={filled} height="12" rx="6" />
      <line className="ops-weight__tick" x1="200" y1="10" x2="200" y2="34" />
      <line className="ops-weight__tick" x1="500" y1="10" x2="500" y2="34" />
      {PURCHASE_STEPS.map((step, index) => (
        <text key={step.lane} x={((index + 0.5) / PURCHASE_STEPS.length) * width} y="62" textAnchor="middle">
          {step.lane}
        </text>
      ))}
    </svg>
  )
}

function Sparkline({ values, kind = 'purchase' }: { values: number[]; kind?: 'purchase' | 'http' }) {
  const width = 320
  const height = 76
  const ref200Y = height - 10 - (Math.min(200, P95_SCALE_MS) / P95_SCALE_MS) * (height - 20)
  const points = values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width
    const y = height - 10 - (Math.min(value, P95_SCALE_MS) / P95_SCALE_MS) * (height - 20)
    return { x, y, value }
  })
  const line =
    points.length === 1
      ? `M 0 ${points[0].y} L ${width} ${points[0].y}`
      : points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  const area = points.length === 0 ? '' : `${line} L ${width} ${height} L 0 ${height} Z`
  const latest = values[values.length - 1]
  return (
    <figure className="ops-spark">
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <defs>
          <linearGradient id="ops-spark-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#987035" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#987035" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line className="ops-spark__base" x1="0" y1={height - 10} x2={width} y2={height - 10} />
        <line className="ops-spark__ref" x1="0" y1={ref200Y} x2={width} y2={ref200Y} />
        {area === '' ? null : <path className="ops-spark__area" d={area} fill="url(#ops-spark-grad)" />}
        {points.length === 0 ? null : <path className="ops-spark__line" d={line} />}
        {points.map((point, idx) => (
          <circle
            key={`${idx}-${point.x}-${point.y}`}
            className={idx === points.length - 1 ? 'ops-spark__dot ops-spark__dot--latest' : 'ops-spark__dot'}
            cx={point.x}
            cy={point.y}
            r={idx === points.length - 1 ? 4.5 : 3}
          >
            <title>{Math.round(point.value)} ms</title>
          </circle>
        ))}
      </svg>
      <figcaption>
        <span>{kind === 'purchase' ? 'p95 de esta sesión' : 'Latencia HTTP media de esta sesión'}</span>
        {latest !== undefined ? <strong className="ops-spark__latest">{Math.round(latest)} ms actual</strong> : null}
      </figcaption>
    </figure>
  )
}

function ScenarioGrid({
  caption,
  cases,
}: {
  caption: string
  cases: ReadonlyArray<{ name: string; load: string; expects: string }>
}) {
  return (
    <div className="admin-ops__cases">
      <h4>{caption}</h4>
      <ul>
        {cases.map((scenario) => (
          <li key={`${caption}-${scenario.name}`}>
            <strong>{scenario.name}</strong>
            <span>{scenario.load}</span>
            <p>{scenario.expects}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

function FlowTopologyBar({
  inFlight,
  requestCount,
}: {
  inFlight: number | undefined
  requestCount: number | undefined
}) {
  return (
    <div className="ops-topology" aria-label="Recorrido e identificación de cada operación">
      <div className="ops-topology__head">
        <span className="ops-topology__eyebrow">Recorrido e identificación</span>
        <span className="ops-topology__live">
          {inFlight !== undefined
            ? `${formatMetric(inFlight)} en curso`
            : requestCount !== undefined
              ? `${formatMetric(requestCount)} compras`
              : 'Esperando lectura'}
        </span>
      </div>
      <ul className="ops-topology__nodes">
        {FLOW_TOPOLOGY.map((node, index) => (
          <li key={node.actor} className={`ops-topology__node ops-topology__node--${node.tone}`} style={{ '--i': index } as CSSProperties}>
            <div className="ops-topology__card">
              <span className="ops-topology__actor">{node.actor}</span>
              <strong className="ops-topology__action">{node.action}</strong>
              <code className="ops-topology__tag">{node.tag}</code>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function FlowList({
  steps,
  label,
  columns = 'four',
  timings = [],
}: {
  steps: ReadonlyArray<{ stepKey: string; title: string; badge: string; detail: string }>
  label: string
  columns?: 'three' | 'four'
  timings?: AdminStepTiming[]
}) {
  const maxStepMs = Math.max(...timings.map((item) => item.p95Millis ?? item.meanMillis ?? 0), 1)
  return (
    <ol className={`admin-ops__flow admin-ops__flow--${columns}`} aria-label={label}>
      {steps.map((step, index) => {
        const timing = timings.find((item) => item.step === step.stepKey)
        const latency = timing ? (timing.p95Millis ?? timing.meanMillis) : null
        const heatRatio = latency === null ? 0 : Math.min(Math.max(latency / maxStepMs, 0.08), 1)
        return (
          <li key={step.title} className="admin-ops__flow-step reveal" style={{ '--i': index } as CSSProperties}>
            <div className="admin-ops__flow-top">
              <span className="admin-ops__flow-index">{index + 1}</span>
              <span className="admin-ops__flow-badge">{step.badge}</span>
            </div>
            <strong>{step.title}</strong>
            <span className="admin-ops__flow-detail">{step.detail}</span>
            {timing ? (
              <div className="admin-ops__flow-telemetry">
                <div className="admin-ops__flow-metrics">
                  <span>p95 {formatMillis(latency)}</span>
                  <span>{formatMetric(timing.count)} ejec.</span>
                </div>
                <span className="admin-ops__flow-heat" aria-hidden="true">
                  <span style={{ width: `${heatRatio * 100}%` }} />
                </span>
              </div>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="admin-ops__more">
      <summary>{title}</summary>
      <div className="admin-ops__more-body">{children}</div>
    </details>
  )
}

export function OperationFlow({
  http,
  concurrency,
  domain,
  series = [],
  seriesKind = 'purchase',
}: {
  http?: AdminHttpTraffic
  concurrency?: AdminConcurrency
  domain?: AdminDomainSnapshot
  series?: number[]
  seriesKind?: 'purchase' | 'http'
}) {
  const purchase = purchaseEndpoint(http)
  const p95 = purchase ? `${formatMetric(purchase.p95Millis)} ms` : null
  const reading = http ? purchaseReading(purchase, concurrency?.poolPending) : null

  return (
    <section className="admin-ops__panel admin-ops__panel--flow" aria-labelledby="admin-ops-flow">
      <header className="admin-ops__panel-head">
        <h2 id="admin-ops-flow">Flujo de una compra</h2>
        <p>La ida y la vuelta se venden en orden por ID antes del lock del paquete. El stress no gasta el catálogo de demo.</p>
      </header>

      <FlowTopologyBar inFlight={domain?.purchasesInFlight} requestCount={purchase?.requestCount} />

      <WeightChart millis={purchase?.p95Millis ?? null} />
      <p className="admin-ops__lane-note">
        La barra es el p95 sobre 1 segundo (cortes en 200 ms y 500 ms). Cada etapa refleja cómo viaja e identifica la transacción.
      </p>

      <FlowList
        steps={PURCHASE_STEPS}
        label="Pasos de la compra"
        columns="three"
        timings={domain?.purchases.steps}
      />

      {reading ? (
        <div className="admin-ops__readout">
          <LatencyGauge millis={purchase?.p95Millis ?? null} />
          <div className="admin-ops__readout-copy">
            <dl className="admin-ops__live" aria-label="Lectura en vivo de la compra">
              <div>
                <dt>p95 de POST /purchases</dt>
                <dd>{p95 ?? 'Sin muestras'}</dd>
              </div>
              <div>
                <dt>Compras medidas</dt>
                <dd>{purchase ? formatMetric(purchase.requestCount) : '0'}</dd>
              </div>
              <div>
                <dt>Conexiones pendientes</dt>
                <dd>{formatMetric(concurrency?.poolPending ?? null)}</dd>
              </div>
            </dl>
            <p className={`admin-ops__reading admin-ops__reading--${reading.tone}`}>
              <strong>{reading.title}</strong>
              <span>{reading.body}</span>
            </p>
            {series.length === 0 ? null : <Sparkline values={series} kind={seriesKind} />}
          </div>
        </div>
      ) : (
        <p className="admin-ops__empty">El p95 aparece cuando el proceso ya midió compras.</p>
      )}

      <More title="Cancelación, estrés y demo">
        <h3>Cancelar</h3>
        <FlowList
          steps={CANCEL_STEPS}
          label="Pasos de la cancelación"
          columns="three"
          timings={domain?.cancellations.steps}
        />
        <h3>Suite corta</h3>
        <p className="admin-ops__empty">
          <span className="admin-ops__code">npm run test:stress</span> y Kubernetes, con dos réplicas.
        </p>
        <ScenarioGrid caption="Suite corta, en local y en Kubernetes" cases={STRESS_CASES} />
        <h3>Load Tests en la VM</h3>
        <p className="admin-ops__empty">El workflow contra la VM. El catálogo y el pico no corren en kind.</p>
        <ScenarioGrid caption="Load Tests contra la VM" cases={VM_CASES} />
        <div className="admin-ops__demo">
          <p>
            Demo con <span className="admin-ops__code">buyer</span> / <span className="admin-ops__code">buyer123</span>.
            Pocos lugares; el resto sale lleno.
          </p>
          <ul className="admin-ops__seed">
            {DEMO_PACKAGES.map((item) => (
              <li key={item.name}>
                <strong>{item.name}</strong>
                <span>{item.seats}</span>
              </li>
            ))}
          </ul>
        </div>
      </More>
    </section>
  )
}
