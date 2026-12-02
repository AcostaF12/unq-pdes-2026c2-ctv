interface ObservabilityConsole {
  id: string
  label: string
  detail: string
  href: string
}

const PUBLISHED_PORTS = {
  grafana: '3001',
  kibana: '5601',
  zipkin: '9411',
  prometheus: '9090',
} as const

function configuredUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function consoleHref(configured: unknown, port: string): string {
  const override = configuredUrl(configured)
  if (override) {
    return override
  }
  const { protocol, hostname } = window.location
  return `${protocol}//${hostname}:${port}`
}

function withoutTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '')
}

/** The Grafana dashboard with the business series: what the admin screen shows, over time. */
export function domainDashboardHref(): string {
  const grafana = consoleHref(import.meta.env.VITE_GRAFANA_URL, PUBLISHED_PORTS.grafana)
  return `${withoutTrailingSlash(grafana)}/d/ctv-domain`
}

/** Where one operation can be followed: its spans in Zipkin and its log lines in Kibana. */
export function traceLinks(traceId: string, at?: string): { spans: string; logs: string } {
  const zipkin = consoleHref(import.meta.env.VITE_ZIPKIN_URL, PUBLISHED_PORTS.zipkin)
  const kibana = consoleHref(import.meta.env.VITE_KIBANA_URL, PUBLISHED_PORTS.kibana)
  const id = encodeURIComponent(traceId)
  return {
    spans: `${withoutTrailingSlash(zipkin)}/zipkin/traces/${id}`,
    logs:
      `${withoutTrailingSlash(kibana)}/app/discover#/?_g=${logTimeRange(at)}` +
      `&_a=(query:(language:kuery,query:'traceId:%22${id}%22'))`,
  }
}

export function observabilityConsoles(): ObservabilityConsole[] {
  return [
    {
      id: 'grafana',
      label: 'Grafana',
      detail: 'Ventas, motivos de rechazo, tiempo por paso, p95, pool y circuit breaker.',
      href: consoleHref(import.meta.env.VITE_GRAFANA_URL, PUBLISHED_PORTS.grafana),
    },
    {
      id: 'kibana',
      label: 'Kibana',
      detail: 'Logs de backend y vuelos, con traceId para cruzar una traza.',
      href: consoleHref(import.meta.env.VITE_KIBANA_URL, PUBLISHED_PORTS.kibana),
    },
    {
      id: 'zipkin',
      label: 'Zipkin',
      detail: 'La compra y sus dos ventas de asiento en vuelos, como una sola traza.',
      href: consoleHref(import.meta.env.VITE_ZIPKIN_URL, PUBLISHED_PORTS.zipkin),
    },
    {
      id: 'prometheus',
      label: 'Prometheus',
      detail: 'Series de los dashboards. En la VM este puerto no se publica.',
      href: consoleHref(import.meta.env.VITE_PROMETHEUS_URL, PUBLISHED_PORTS.prometheus),
    },
  ]
}

function logTimeRange(at?: string): string {
  const stamp = at ? new Date(at).getTime() : NaN
  if (!Number.isFinite(stamp)) return '(time:(from:now-24h,to:now))'
  const from = encodeURIComponent(new Date(stamp - 15 * 60_000).toISOString())
  const to = encodeURIComponent(new Date(stamp + 15 * 60_000).toISOString())
  return `(time:(from:'${from}',to:'${to}'))`
}

export function requestLogLink(requestId: string, at?: string): string {
  const kibana = consoleHref(import.meta.env.VITE_KIBANA_URL, PUBLISHED_PORTS.kibana)
  return `${withoutTrailingSlash(kibana)}/app/discover#/?_g=${logTimeRange(at)}`
    + `&_a=(query:(language:kuery,query:'requestId:%22${encodeURIComponent(requestId)}%22'))`
}
