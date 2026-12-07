import { Color, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene } from 'three';
import { PALETTE } from './geometry';

/**
 * Stylised water: a lit standard material (so it receives shadows) with
 * gentle vertex waves and procedural colour bands injected via onBeforeCompile.
 * Physics treats the surface as flat; the waves are purely visual.
 */
export class Water {
  readonly mesh: Mesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uDeep: { value: new Color(PALETTE.waterDeep) },
    uShallow: { value: new Color(PALETTE.waterShallow) },
    uFoam: { value: new Color(PALETTE.foam) },
  };

  constructor(scene: Scene) {
    const geo = new PlaneGeometry(1600, 1600, 160, 160);
    geo.rotateX(-Math.PI / 2);
    const mat = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.05 });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          varying vec3 vWorld;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 wp0 = modelMatrix * vec4(transformed, 1.0);
          transformed.y += sin(wp0.x * 0.18 + uTime * 1.1) * 0.05 + cos(wp0.z * 0.21 + uTime * 0.9) * 0.05;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform vec3 uDeep;
          uniform vec3 uShallow;
          uniform vec3 uFoam;
          varying vec3 vWorld;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 p = vWorld.xz;
          float w = sin(p.x * 0.11 + sin(p.y * 0.07 + uTime * 0.4) * 2.0 + uTime * 0.6)
                  + sin(p.y * 0.13 + sin(p.x * 0.05 - uTime * 0.3) * 2.0 - uTime * 0.5);
          vec3 water = mix(uDeep, uShallow, smoothstep(-1.6, 1.8, w));
          float glint = smoothstep(1.72, 1.95, w);
          water = mix(water, uFoam, glint * 0.55);
          diffuseColor.rgb = water;`,
        );
    };
    this.mesh = new Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }

  update(time: number, focusX: number, focusZ: number): void {
    this.uniforms.uTime.value = time;
    // Snap to a grid step so the wave pattern (world-space) doesn't swim.
    this.mesh.position.set(Math.round(focusX / 10) * 10, 0, Math.round(focusZ / 10) * 10);
  }
}
