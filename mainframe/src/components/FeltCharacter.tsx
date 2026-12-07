import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { aria } from '../character/bus'
import { createBackdrop } from '../character/backdrop'
import { buildCharacter } from '../character/character'
import { bindShadow, LIGHT } from '../character/felt'
import { pixelAngle } from '../character/strays'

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

    // The canvas runs at the screen's density; the character is drawn offscreen at
    // `scale` of that, with MSAA that can be dropped at runtime on weak GPUs,
    // then tone-mapped onto the painted backdrop.
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    const canvasRatio = Math.min(window.devicePixelRatio, 1.5)
    renderer.setPixelRatio(canvasRatio)
    let scale = 1
    let msaa = true
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(renderer.domElement)
    Object.assign(renderer.domElement.style, { display: 'block', width: '100%', height: '100%' })
    const hdr = renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float')
    const frameRT = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType })

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    const key = new THREE.DirectionalLight(LIGHT.keyColor, 2.4)
    key.position.copy(LIGHT.key).multiplyScalar(8).add(new THREE.Vector3(0, 0.9, 0))
    key.target.position.set(0, 0.9, 0)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.6, bottom: -1.2, near: 3, far: 14 })
    key.shadow.camera.updateProjectionMatrix()
    key.shadow.bias = -0.0004
    key.shadow.normalBias = 0.01
    key.shadow.radius = 3
    scene.add(key.target)
    bindShadow(key)
    const fill = new THREE.DirectionalLight(LIGHT.fillColor, 1.1)
    fill.position.copy(LIGHT.fill).multiplyScalar(10)
    scene.add(key, fill, new THREE.HemisphereLight(LIGHT.skyColor, LIGHT.groundColor, 0.6))

    const bg = createBackdrop(renderer)
    const rig = buildCharacter(false)
    scene.add(rig.root)

    // final pass: backdrop as painted, then the character tone-mapped over it
    const post = new THREE.Scene()
    const postCam = new THREE.Camera()
    const comp = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { uFrame: { value: frameRT.texture }, uTexel: { value: new THREE.Vector2(1, 1) }, uSharp: { value: 0 } },
        vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uFrame; uniform vec2 uTexel; uniform float uSharp; varying vec2 vUv;
          void main() {
            vec4 c = texture2D(uFrame, vUv);
            // sharpen when drawn below full resolution (only inside the character, never its edge)
            if (uSharp > 0.0) {
              vec4 n = texture2D(uFrame, vUv + vec2(0.0, uTexel.y));
              vec4 s = texture2D(uFrame, vUv - vec2(0.0, uTexel.y));
              vec4 e = texture2D(uFrame, vUv + vec2(uTexel.x, 0.0));
              vec4 w = texture2D(uFrame, vUv - vec2(uTexel.x, 0.0));
              float solid = smoothstep(0.97, 1.0, min(min(n.a, s.a), min(min(e.a, w.a), c.a)));
              float k = uSharp * solid;
              c.rgb = max(c.rgb * (1.0 + 4.0 * k) - k * (n.rgb + s.rgb + e.rgb + w.rgb), 0.0);
            }
            if (c.a < 0.002) discard;
            gl_FragColor = vec4(c.rgb / c.a, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a);
          }
        `,
      }),
    )
    comp.frustumCulled = false
    comp.renderOrder = 1
    post.add(bg.mesh, comp)
    if (import.meta.env.DEV) Object.assign(window, { __aria: { renderer, scene, stats: () => ({ scale, msaa, frames, frameTime }) } })

    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50)
    const headAnchor = new THREE.Vector3(0, 1.05, 0)
    const charScreen = new THREE.Vector2(0.7, 0.5)

    const layout = () => {
      const w = host.clientWidth
      const h = host.clientHeight
      renderer.setSize(w, h, false)
      const buf = renderer.getDrawingBufferSize(new THREE.Vector2())
      frameRT.setSize(Math.round(buf.x * scale), Math.round(buf.y * scale))
      comp.material.uniforms.uTexel.value.set(1 / frameRT.width, 1 / frameRT.height)
      comp.material.uniforms.uSharp.value = THREE.MathUtils.clamp((1 - scale) * 0.9, 0, 0.4)
      const aspect = w / h
      camera.aspect = aspect
      const portrait = aspect < 0.9
      camera.fov = portrait ? 30 : 26
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      // on phones it's a close-up like the inspo: the head fills most of the width,
      // only the collar and shoulders show below it
      const dist = portrait ? THREE.MathUtils.clamp(0.8 / (tanHalf * aspect), 5, 9) : 5.3
      camera.updateProjectionMatrix()
      const halfH = dist * tanHalf
      pixelAngle.value = (2 * tanHalf) / (buf.y * scale)
      const halfW = halfH * aspect
      // where the head sits on screen: right of the copy on wide screens, above it on phones
      const sx = portrait ? 0.53 : aspect > 1.5 ? 0.67 : 0.64
      const sy = portrait ? 0.68 : 0.56
      charScreen.set(sx, sy)
      camera.position.set(headAnchor.x - (sx - 0.5) * 2 * halfW, headAnchor.y - (sy - 0.5) * 2 * halfH, dist)
      camera.lookAt(camera.position.x, camera.position.y, 0)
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
    // click or tap on his face (not on a button or link): he winks and grins
    const headCenter = new THREE.Vector3()
    const headSphere = new THREE.Sphere(headCenter, 0.72)
    const clickRay = new THREE.Raycaster()
    const onPoke = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.('button, a')) return
      const r = host.getBoundingClientRect()
      const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      clickRay.setFromCamera(p, camera)
      rig.head.getWorldPosition(headCenter)
      headCenter.y += 0.55
      if (clickRay.ray.intersectsSphere(headSphere)) aria.winkAt = performance.now()
    }
    window.addEventListener('pointerdown', onPoke)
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
        joy: Math.max(aria.joy, now - aria.winkAt < 1400 ? 1 : 0),
        nodAge: (now - aria.nodAt) / 1000,
        winkAge: (now - aria.winkAt) / 1000,
        calm,
      })
      renderer.setRenderTarget(frameRT)
      renderer.setClearColor(0x000000, 0)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      renderer.render(post, postCam)

      // keep it smooth on weak GPUs: first drop MSAA, then resolution
      frames++
      frameTime += dt
      if (frames === 24) {
        const avg = frameTime / frames
        if (avg > 1 / 45) {
          // very slow devices drop MSAA and resolution together, so they catch up in a second
          const verySlow = avg > 1 / 28
          if (msaa) {
            msaa = false
            frameRT.samples = 0
            frameRT.dispose()
            rig.setMsaa(false)
          }
          if ((!msaa || verySlow) && scale > 0.6 && (verySlow || !msaa)) {
            scale = Math.max(0.6, scale * (verySlow ? 0.8 : 0.9))
            layout()
          }
        } else if (avg < 1 / 57 && scale < 1) {
          scale = Math.min(1, scale * 1.08)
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
      window.removeEventListener('pointerdown', onPoke)
      rig.dispose()
      bg.dispose()
      frameRT.dispose()
      comp.geometry.dispose()
      comp.material.dispose()
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return <div ref={hostRef} aria-hidden="true" className="fixed inset-0 z-0 h-full w-full" style={{ background: '#5e0010' }} />
}
