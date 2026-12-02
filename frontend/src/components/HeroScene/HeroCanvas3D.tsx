import { useEffect, useRef, useState } from 'react'

interface HeroCanvas3DProps {
  variant?: 'banner' | 'auth'
  focusCity?: string
}

interface RouteArc {
  curve: import('three').QuadraticBezierCurve3
  tracer: import('three').Mesh
  speed: number
  offset: number
}

function latLonToVec3(
  THREE: typeof import('three'),
  latDeg: number,
  lonDeg: number,
  radius: number,
): import('three').Vector3 {
  const phi = (90 - latDeg) * (Math.PI / 180)
  const theta = (lonDeg + 180) * (Math.PI / 180)
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  )
}

const CITY_COORDS: Record<string, [number, number]> = {
  BUE: [-34.6, -58.4],
  PAR: [48.85, 2.35],
  LON: [51.5, -0.12],
  ROM: [41.9, 12.5],
  NYC: [40.71, -74.0],
  TYO: [35.68, 139.76],
  RIO: [-22.9, -43.17],
  BCN: [41.38, 2.17],
  CUN: [21.16, -86.85],
  DXB: [25.2, 55.27],
}

const FLIGHT_ROUTES: [string, string][] = [
  ['BUE', 'PAR'],
  ['BUE', 'NYC'],
  ['PAR', 'TYO'],
  ['NYC', 'ROM'],
  ['RIO', 'DXB'],
  ['BCN', 'CUN'],
]

export function HeroCanvas3D({ variant = 'banner', focusCity = '' }: HeroCanvas3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const focusCityRef = useRef(focusCity)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    focusCityRef.current = focusCity
  }, [focusCity])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return
    }
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
      return
    }

    let cancelled = false
    let cleanup: (() => void) | undefined

    void (async () => {
      try {
        const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
        if (!gl) {
          return
        }
        const THREE = await import('three')
        if (cancelled) {
          return
        }

        const renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: true,
          powerPreference: 'high-performance',
        })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))

        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 40)
        camera.position.set(0, 0.15, variant === 'auth' ? 5.8 : 4.8)

        const globeGroup = new THREE.Group()
        globeGroup.position.set(variant === 'auth' ? 0.35 : 1.75, variant === 'auth' ? 0.1 : -0.1, 0)
        scene.add(globeGroup)

        const disposables: { dispose: () => void }[] = []
        const radius = variant === 'auth' ? 1.45 : 1.38

        // Core obsidian sphere
        const coreGeo = new THREE.SphereGeometry(radius * 0.985, 32, 24)
        const coreMat = new THREE.MeshBasicMaterial({ color: 0x0f1218, transparent: true, opacity: 0.88 })
        disposables.push(coreGeo, coreMat)
        globeGroup.add(new THREE.Mesh(coreGeo, coreMat))

        // Champagne wireframe geodesic shell
        const wireGeo = new THREE.IcosahedronGeometry(radius, 2)
        const wireMat = new THREE.MeshBasicMaterial({
          color: 0xd6b67d,
          wireframe: true,
          transparent: true,
          opacity: 0.22,
        })
        disposables.push(wireGeo, wireMat)
        globeGroup.add(new THREE.Mesh(wireGeo, wireMat))

        // Orbital rings
        const ringGeo = new THREE.TorusGeometry(radius * 1.18, 0.007, 8, 96)
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xe2c48c,
          transparent: true,
          opacity: 0.32,
        })
        disposables.push(ringGeo, ringMat)

        const ringA = new THREE.Mesh(ringGeo, ringMat)
        ringA.rotation.set(Math.PI * 0.38, Math.PI * 0.14, 0)
        globeGroup.add(ringA)

        const ringB = new THREE.Mesh(ringGeo, ringMat)
        ringB.rotation.set(-Math.PI * 0.26, Math.PI * 0.42, 0.3)
        globeGroup.add(ringB)

        // City nodes + 3D flight arcs + traveling beacons
        const nodeGeo = new THREE.SphereGeometry(0.032, 10, 10)
        const nodeMat = new THREE.MeshBasicMaterial({ color: 0xf4dfb4 })
        const activeNodeMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 })
        const arcMat = new THREE.LineBasicMaterial({ color: 0xd6b67d, transparent: true, opacity: 0.48 })
        const tracerGeo = new THREE.SphereGeometry(0.038, 10, 10)
        const tracerMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
        disposables.push(nodeGeo, nodeMat, activeNodeMat, arcMat, tracerGeo, tracerMat)

        const cityNodes = new Map<string, import('three').Mesh>()
        Object.entries(CITY_COORDS).forEach(([code, [lat, lon]]) => {
          const node = new THREE.Mesh(nodeGeo, nodeMat)
          node.position.copy(latLonToVec3(THREE, lat, lon, radius * 1.01))
          globeGroup.add(node)
          cityNodes.set(code, node)
        })

        const routeArcs: RouteArc[] = FLIGHT_ROUTES.map(([fromCode, toCode], idx) => {
          const [latA, lonA] = CITY_COORDS[fromCode]
          const [latB, lonB] = CITY_COORDS[toCode]
          const start = latLonToVec3(THREE, latA, lonA, radius * 1.01)
          const end = latLonToVec3(THREE, latB, lonB, radius * 1.01)
          const mid = start.clone().add(end).multiplyScalar(0.5)
          const dist = start.distanceTo(end)
          mid.normalize().multiplyScalar(radius + dist * 0.34)

          const curve = new THREE.QuadraticBezierCurve3(start, mid, end)
          const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(44))
          disposables.push(arcGeo)
          globeGroup.add(new THREE.Line(arcGeo, arcMat))

          const tracer = new THREE.Mesh(tracerGeo, tracerMat)
          globeGroup.add(tracer)
          return { curve, tracer, speed: 0.16 + idx * 0.03, offset: idx * 0.21 }
        })

        // Ambient starfield / luxury dust
        const particleCount = 140
        const positions = new Float32Array(particleCount * 3)
        for (let i = 0; i < particleCount; i += 1) {
          positions[i * 3] = (Math.random() - 0.5) * 9.5
          positions[i * 3 + 1] = (Math.random() - 0.5) * 4.2
          positions[i * 3 + 2] = (Math.random() - 0.5) * 4.5 - 1.2
        }
        const dustGeo = new THREE.BufferGeometry()
        dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
        const dustMat = new THREE.PointsMaterial({
          color: 0xe6c992,
          size: 0.028,
          transparent: true,
          opacity: 0.65,
        })
        disposables.push(dustGeo, dustMat)
        const dust = new THREE.Points(dustGeo, dustMat)
        scene.add(dust)

        const host = canvas.parentElement?.parentElement ?? canvas.parentElement
        const syncSize = () => {
          const rect = (canvas.parentElement ?? canvas).getBoundingClientRect()
          if (rect.width <= 0 || rect.height <= 0) {
            return
          }
          renderer.setSize(rect.width, rect.height, false)
          camera.aspect = rect.width / rect.height
          camera.updateProjectionMatrix()
        }
        syncSize()

        let resizeObserver: ResizeObserver | undefined
        if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
          resizeObserver = new ResizeObserver(syncSize)
          resizeObserver.observe(canvas.parentElement)
        }

        let targetX = 0
        let targetY = 0
        const onPointerMove = (event: PointerEvent) => {
          if (!host) return
          const rect = host.getBoundingClientRect()
          if (rect.width <= 0 || rect.height <= 0) return
          targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 0.32
          targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 0.22
        }
        host?.addEventListener('pointermove', onPointerMove, { passive: true })

        let visible = true
        let intersectionObserver: IntersectionObserver | undefined
        if (typeof IntersectionObserver !== 'undefined' && host) {
          intersectionObserver = new IntersectionObserver((entries) => {
            visible = entries[0]?.isIntersecting ?? true
          })
          intersectionObserver.observe(host)
        }

        let rafId = 0
        let started = false
        let elapsed = 0
        let lastTime = performance.now()

        const tick = (now: number) => {
          rafId = requestAnimationFrame(tick)
          if (!visible || document.hidden) {
            lastTime = now
            return
          }
          const dt = Math.min((now - lastTime) / 1000, 0.05)
          lastTime = now
          elapsed += dt

          const activeCode = focusCityRef.current
          const focusedCoords = activeCode ? CITY_COORDS[activeCode] : undefined

          if (focusedCoords) {
            const [lat, lon] = focusedCoords
            const targetRotY = -(lon * Math.PI) / 180 - Math.PI * 0.5
            const targetRotX = (lat * Math.PI) / 180 * 0.6
            globeGroup.rotation.y += (targetRotY - globeGroup.rotation.y) * 0.05
            globeGroup.rotation.x += (targetRotX + targetY - globeGroup.rotation.x) * 0.06
          } else {
            globeGroup.rotation.y += dt * 0.14
            globeGroup.rotation.x += (0.28 + targetY - globeGroup.rotation.x) * 0.06
          }
          globeGroup.rotation.z += (-0.18 + targetX * 0.4 - globeGroup.rotation.z) * 0.06
          ringA.rotation.z += dt * 0.12
          ringB.rotation.x -= dt * 0.09

          for (const [code, node] of cityNodes.entries()) {
            const isTarget = code === activeCode
            const pulse = isTarget ? 1.85 + Math.sin(elapsed * 5) * 0.35 : 1
            node.scale.setScalar(pulse)
            node.material = isTarget ? activeNodeMat : nodeMat
          }

          dust.rotation.y = elapsed * 0.02 + targetX * 0.25
          dust.rotation.x = targetY * 0.18

          for (const arc of routeArcs) {
            const t = (elapsed * arc.speed + arc.offset) % 1
            arc.tracer.position.copy(arc.curve.getPoint(t))
          }

          renderer.render(scene, camera)
          if (!started) {
            started = true
            setReady(true)
          }
        }
        rafId = requestAnimationFrame(tick)

        cleanup = () => {
          cancelAnimationFrame(rafId)
          resizeObserver?.disconnect()
          intersectionObserver?.disconnect()
          host?.removeEventListener('pointermove', onPointerMove)
          for (const item of disposables) {
            item.dispose()
          }
          renderer.dispose()
        }
      } catch {
        // WebGL unavailable (e.g. software/test environments): keep CSS/SVG backdrop cleanly.
      }
    })()

    return () => {
      cancelled = true
      cleanup?.()
    }
  }, [variant])

  return (
    <canvas
      ref={canvasRef}
      className={ready ? 'hero__canvas hero__canvas--ready' : 'hero__canvas'}
      aria-hidden="true"
    />
  )
}
