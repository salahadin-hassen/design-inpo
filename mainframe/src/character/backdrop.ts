import * as THREE from 'three'

/**
 * Full-screen painted backdrop: deep crimson at the edges, a bright red glow
 * behind the character, broken up into soft, blotchy watercolour rings.
 * It is painted once per resize into a texture; each frame only copies it.
 */
export function createBackdrop(renderer: THREE.WebGLRenderer) {
  const paint = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uRes: { value: new THREE.Vector2(1, 1) },
      uCenter: { value: new THREE.Vector2(0.7, 0.45) },
      uTime: { value: 3.7 },
      uDeep: { value: new THREE.Color('#560010') },
      uMid: { value: new THREE.Color('#b30d25') },
      uBright: { value: new THREE.Color('#f2303f') },
    },
    vertexShader: /* glsl */ `
      void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 uRes; uniform vec2 uCenter; uniform float uTime;
      uniform vec3 uDeep; uniform vec3 uMid; uniform vec3 uBright;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 uv = gl_FragCoord.xy / uRes;
        float aspect = uRes.x / uRes.y;
        vec2 p = (uv - uCenter) * vec2(aspect, 1.0);
        vec2 w = vec2(fbm(p * 1.6 + uTime * 0.015), fbm(p * 1.6 - uTime * 0.012 + 5.2));
        float r = length(p) + (fbm(p * 2.4 + w * 1.8) - 0.5) * 0.34;
        // watercolour: soft terraces with darker pigment pooling at each edge
        float bands = r * 3.4;
        float terrace = (floor(bands) + smoothstep(0.0, 0.9, fract(bands))) / 3.4;
        float edge = smoothstep(0.82, 1.0, fract(bands)) * 0.025;
        float t = mix(r, terrace, 0.35);
        vec3 col = mix(uBright, uMid, smoothstep(0.05, 0.75, t));
        col = mix(col, uDeep, smoothstep(0.6, 1.45, t));
        col *= 1.0 - edge;
        col *= 0.94 + 0.1 * fbm(uv * vec2(aspect, 1.0) * 9.0);
        col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.018;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  })
  const quad = new THREE.PlaneGeometry(2, 2)
  const paintScene = new THREE.Scene()
  const paintMesh = new THREE.Mesh(quad, paint)
  paintMesh.frustumCulled = false
  paintScene.add(paintMesh)
  const cam = new THREE.Camera()
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false })

  const show = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uMap: { value: target.texture }, uRes: { value: new THREE.Vector2(1, 1) } },
    vertexShader: /* glsl */ `void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform vec2 uRes;
      void main() {
        gl_FragColor = texture2D(uMap, gl_FragCoord.xy / uRes);
        #include <colorspace_fragment>
      }
    `,
  })
  const mesh = new THREE.Mesh(quad, show)
  mesh.frustumCulled = false
  mesh.renderOrder = -1

  return {
    mesh,
    /** repaint for a new drawing-buffer size and character position (0..1, y up) */
    paint(width: number, height: number, cx: number, cy: number) {
      target.setSize(width, height)
      paint.uniforms.uRes.value.set(width, height)
      paint.uniforms.uCenter.value.set(cx, cy)
      show.uniforms.uRes.value.set(width, height)
      const prev = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      renderer.render(paintScene, cam)
      renderer.setRenderTarget(prev)
    },
    dispose() {
      quad.dispose()
      paint.dispose()
      show.dispose()
      target.dispose()
    },
  }
}
