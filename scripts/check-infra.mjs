import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
// Never read local credentials or print a rendered Compose model: it contains secrets.
const env = {
  ...process.env,
  JWT_SECRET: 'infrastructure-check-only-secret-32-bytes',
  CTV_IMAGE_TAG: '0123456789abcdef0123456789abcdef01234567',
  BACKEND_DB_PORT: '5433',
  FLIGHTS_DB_PORT: '5434',
}

function compose(files, profiles = []) {
  const result = spawnSync('docker', [
    'compose', '--env-file', '.env.example',
    ...files.flatMap((file) => ['-f', file]),
    ...profiles.flatMap((profile) => ['--profile', profile]),
    'config', '--format', 'json',
  ], { cwd: root, env, encoding: 'utf8' })
  assert.equal(result.status, 0, `Compose validation failed for ${files.join(', ')}. Verify Docker Compose is installed.`)
  return JSON.parse(result.stdout)
}

const base = compose(['docker-compose.yml'], ['monitoring'])
const prod = compose(['docker-compose.yml', 'docker-compose.prod.yml'], ['monitoring'])
let checks = 0
for (const [mode, model] of [['local', base], ['VM', prod]]) {
  for (const [name, service] of Object.entries(model.services)) {
    assert.equal(service.logging.driver, 'local', `${mode}/${name}: bounded logging required`)
    assert.equal(service.logging.options['max-size'], '10m')
    assert.equal(service.logging.options['max-file'], '3')
    assert.equal(service.restart, name === 'kibana-setup' ? 'no' : 'unless-stopped', `${mode}/${name}: wrong lifecycle`)
    checks++
  }
  for (const name of ['backend', 'flights-service']) {
    const service = model.services[name]
    assert.ok(service.healthcheck.test.some((part) => part.endsWith('/actuator/health/readiness')), `${mode}/${name}: use readiness`)
    assert.equal(service.stop_grace_period, '40s', `${mode}/${name}: allow Spring to drain requests`)
  }
  assert.equal(model.services.frontend.depends_on.backend.condition, 'service_healthy')
  assert.ok(model.services.frontend.healthcheck.test.some((part) => part.endsWith('/healthz')))
}

for (const name of ['backend-postgres', 'flights-postgres', 'elasticsearch', 'logstash', 'prometheus', 'flights-service']) {
  assert.equal(prod.services[name].ports?.length ?? 0, 0, `VM/${name}: internal ports must not be published`)
}
for (const name of ['backend', 'flights-service', 'frontend']) {
  const service = prod.services[name]
  assert.ok(service.image.endsWith(`:${env.CTV_IMAGE_TAG}`), `VM/${name}: pin the selected release`)
  assert.ok(!service.build, `VM/${name}: deploy published images`)
  assert.equal(service.read_only, true)
  assert.ok(service.cap_drop.includes('ALL'))
  assert.ok(service.security_opt.includes('no-new-privileges:true'))
  assert.ok(service.tmpfs.some((mount) => mount.startsWith('/tmp:') && mount.includes('size=64m')))
}

const e2e = compose(['docker-compose.e2e.yml'])
assert.deepEqual(e2e.services.backend.ports.map((port) => port.published), ['18080'])
assert.deepEqual(e2e.services['flights-service'].ports.map((port) => port.published), ['18081'])
assert.deepEqual(e2e.services.frontend.ports.map((port) => port.published), ['18090'])
console.log(`Infrastructure contracts passed (${checks} service configurations, local/VM lifecycle, release images and isolated E2E ports).`)
