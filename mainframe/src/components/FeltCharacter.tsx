import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { aria } from '../character/bus'
import { createBackdrop } from '../character/backdrop'
import { buildCharacter } from '../character/character'
import { LIGHT } from '../character/felt'

/**
 * Real-time felt puppet that replaces the scrub video. It looks at the
 * cursor (or finger), glances at hovered buttons, talks while the intro types
 * out, blinks, breathes, and nods when you copy the email.
 */
export default function FeltCharacter() {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    const maxRatio = Math.min(window.devicePixelRatio, 1.5)
    let ratio = maxRatio
    renderer.setPixelRatio(ratio)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(renderer.domElement)
    Object.assign(renderer.domElement.style, { display: 'block', width: '100%', height: '100%' })
    const gl = renderer.getContext()
    const hardAlpha = (gl.getParameter(gl.SAMPLES) as number) === 0

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    const key = new THREE.DirectionalLight(LIGHT.keyColor, 2.4)
    key.position.copy(LIGHT.key).multiplyScalar(10)
    const fill = new THREE.DirectionalLight(LIGHT.fillColor, 1.1)
    fill.position.copy(LIGHT.fill).multiplyScalar(10)
    scene.add(key, fill, new THREE.HemisphereLight(LIGHT.skyColor, LIGHT.groundColor, 0.6))

    const bg = createBackdrop(renderer)
    scene.add(bg.mesh)
    const rig = buildCharacter(hardAlpha)
    scene.add(rig.root)
    if (import.meta.env.DEV) Object.assign(window, { __aria: { renderer, scene, stats: () => ({ ratio, frames, frameTime }) } })

    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50)
    const headAnchor = new THREE.Vector3(0, 1.05, 0)
    const charScreen = new THREE.Vector2(0.7, 0.5)

    const layout = () => {
      const w = host.clientWidth
      const h = host.clientHeight
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
      const aspect = w / h
      camera.aspect = aspect
      const portrait = aspect < 0.9
      camera.fov = portrait ? 30 : 26
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      // on narrow screens back the camera off until the shoulders fit the width
      const dist = portrait ? Math.max(7.2, 1.25 / (tanHalf * aspect)) : 6.2
      camera.updateProjectionMatrix()
      const halfH = dist * tanHalf
      const halfW = halfH * aspect
      // where the head sits on screen: right of the copy on wide screens, above it on phones
      const sx = portrait ? 0.5 : aspect > 1.5 ? 0.7 : 0.66
      const sy = portrait ? 0.7 : 0.56
      charScreen.set(sx, sy)
      camera.position.set(headAnchor.x - (sx - 0.5) * 2 * halfW, headAnchor.y - (sy - 0.5) * 2 * halfH, dist)
      camera.lookAt(camera.position.x, camera.position.y, 0)
      const buf = renderer.getDrawingBufferSize(new THREE.Vector2())
      bg.paint(buf.x, buf.y, sx, sy - 0.08)
    }
    layout()
    const ro = new ResizeObserver(layout)
    ro.observe(host)

    // pointer → a point on a plane in front of the character
    const ndc = new THREE.Vector2(0.2, 0.1)
    let lastMove = -Infinity
    const toNdc = (x: number, y: number) => {
      const r = host.getBoundingClientRect()
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    }
    const onMove = (e: PointerEvent) => {
      toNdc(e.clientX, e.clientY)
      lastMove = performance.now()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onMove, { passive: true })

    const raycaster = new THREE.Raycaster()
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -2.4)
    const target = new THREE.Vector3(0, 1.05, 3)
    const hit = new THREE.Vector3()
    const idle = new THREE.Vector2()
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const timer = new THREE.Timer()
    timer.connect(document)
    let raf = 0
    let frames = 0
    let frameTime = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      timer.update()
      const dt = Math.min(timer.getDelta(), 1 / 20)
      const t = timer.getElapsed()
      const now = performance.now()

      let look = ndc
      if (aria.focus) {
        toNdc(aria.focus.x, aria.focus.y)
        look = ndc
      } else if (now - lastMove > 3500 && !calm) {
        // nobody around: drift the gaze slowly, now and then towards the viewer
        const phase = Math.floor(t / 2.6)
        const seed = Math.sin(phase * 91.7) * 0.5 + 0.5
        const charNdcX = charScreen.x * 2 - 1
        idle.set(phase % 3 === 0 ? charNdcX : charNdcX + (seed - 0.5) * 1.4, (charScreen.y * 2 - 1) + (Math.cos(phase * 13.1) * 0.3))
        look = idle
      }
      raycaster.setFromCamera(look, camera)
      if (raycaster.ray.intersectPlane(plane, hit)) target.lerp(hit, 1 - Math.exp(-12 * dt))

      aria.talk *= Math.exp(-dt * 9)
      rig.update(dt, t, {
        target,
        talk: aria.talk,
        joy: aria.joy,
        nodAge: (now - aria.nodAt) / 1000,
        calm,
      })
      renderer.render(scene, camera)

      // keep it smooth on weak GPUs: trade resolution for frame rate
      frames++
      frameTime += dt
      if (frames === 40) {
        const avg = frameTime / frames
        if (avg > 1 / 45 && ratio > 0.7) {
          ratio = Math.max(0.7, ratio * 0.88)
          layout()
        } else if (avg < 1 / 58 && ratio < maxRatio) {
          ratio = Math.min(maxRatio, ratio * 1.1)
          layout()
        }
        frames = 0
        frameTime = 0
      }
    }
    frame()

    return () => {
      cancelAnimationFrame(raf)
      timer.dispose()
      ro.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
      rig.dispose()
      bg.dispose()
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return <div ref={hostRef} aria-hidden="true" className="fixed inset-0 z-0 h-full w-full" style={{ background: '#5e0010' }} />
}
