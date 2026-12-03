import { describe, expect, it } from 'vitest'
import { parisPackage } from '../../../test/fixtures'
import {
  buildK6Command,
  buildPresetScenario,
  buildScenarioProfile,
  computeRunMetrics,
  parsePastedPayload,
  serializeScenario,
} from './scenarioModel'

describe('scenarioModel', () => {
  it('builds preset scenarios and timeline graph points', () => {
    const spike = buildPresetScenario('catalog-spike')
    const points = buildScenarioProfile(spike)

    expect(spike.peakVus).toBe(50)
    expect(points.length).toBeGreaterThanOrEqual(8)
    expect(Math.max(...points.map((p) => p.vus))).toBeGreaterThanOrEqual(45)
  })

  it('builds runnable k6 commands with current parameters', () => {
    const scenario = buildPresetScenario('last-seat-stress')
    scenario.buyers = 25
    scenario.seats = 4
    expect(buildK6Command(scenario)).toBe('k6 run -e BUYERS=25 -e SEATS=4 load-tests/last-seat-stress.js')

    const catalog = buildPresetScenario('catalog-load')
    catalog.vus = 30
    catalog.durationSec = 45
    expect(buildK6Command(catalog)).toBe('k6 run -e VUS=30 -e DURATION=45s load-tests/catalog-load.js')
  })

  it('parses pasted k6 terminal output into a graphable run', () => {
    const result = parsePastedPayload(`
      http_req_duration..........: avg=95ms med=82ms p(95)=240.5ms
      http_reqs..................: 120 12/s
      purchases_succeeded........: 5
      purchases_rejected.........: 7
      purchases_unexpected.......: 0
      checks.....................: 100.00%
    `)

    expect(result.kind).toBe('run')
    if (result.kind === 'run') {
      expect(result.run.p95Ms).toBe(240.5)
      expect(result.run.p50Ms).toBe(82)
      expect(result.run.succeeded).toBe(5)
      expect(result.run.rejected).toBe(7)
      expect(result.run.checksPercent).toBe(100)
      expect(result.run.samplesMs.length).toBeGreaterThan(0)
    }
  })

  it('parses pasted k6 JSON summary and k6 CLI commands', () => {
    const jsonSummary = parsePastedPayload(
      JSON.stringify({
        metrics: {
          http_req_duration: { values: { med: 64, 'p(95)': 190.2 } },
          http_reqs: { values: { count: 80 } },
          checks: { values: { rate: 0.985 } },
        },
      }),
    )
    expect(jsonSummary.kind).toBe('run')
    if (jsonSummary.kind === 'run') {
      expect(jsonSummary.run.p95Ms).toBe(190.2)
      expect(jsonSummary.run.checksPercent).toBe(98.5)
    }

    const cmd = parsePastedPayload('k6 run -e VUS=40 -e DURATION=90s load-tests/catalog-load.js')
    expect(cmd.kind).toBe('scenario')
    if (cmd.kind === 'scenario') {
      expect(cmd.scenario.presetId).toBe('catalog-load')
      expect(cmd.scenario.vus).toBe(40)
      expect(cmd.scenario.durationSec).toBe(90)
    }
  })

  it('parses pasted scenario JSON and package JSON cleanly', () => {
    const original = buildPresetScenario('purchase-throughput')
    original.name = 'Escenario copiado'
    const roundTrip = parsePastedPayload(serializeScenario(original))
    expect(roundTrip.kind).toBe('scenario')
    if (roundTrip.kind === 'scenario') {
      expect(roundTrip.scenario.name).toBe('Escenario copiado')
      expect(roundTrip.scenario.steps).toHaveLength(original.steps.length)
    }

    const pkgResult = parsePastedPayload(JSON.stringify(parisPackage))
    expect(pkgResult.kind).toBe('package')
    if (pkgResult.kind === 'package') {
      expect(pkgResult.pkg.name).toBe(parisPackage.name)
      expect(pkgResult.payload).toMatchObject({
        name: parisPackage.name,
        hotelId: parisPackage.hotel.id,
        outboundFlightId: parisPackage.outboundFlightId,
        returnFlightId: parisPackage.returnFlightId,
        price: parisPackage.price,
      })
    }
  })

  it('computes run metrics percentiles and status breakdown', () => {
    const run = computeRunMetrics('test', 'live', [
      { durationMs: 40, status: 200 },
      { durationMs: 80, status: 201 },
      { durationMs: 120, status: 400 },
      { durationMs: 250, status: 500 },
    ])
    expect(run.totalRequests).toBe(4)
    expect(run.succeeded).toBe(2)
    expect(run.rejected).toBe(1)
    expect(run.errors).toBe(1)
    expect(run.p50Ms).toBe(80)
    expect(run.p95Ms).toBe(250)
  })
})
