import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, Vector3, type ColorRepresentation } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Helpers for stylised low-poly art: every model is built from primitives,
 * flattened into one vertex-coloured geometry and drawn with one shared
 * flat-shaded material.
 */

export const PALETTE = {
  waterDeep: '#0b8aa6',
  waterShallow: '#38d3cf',
  foam: '#f2fffd',
  sand: '#f3c983',
  sandDark: '#dca866',
  grass: '#8fd16a',
  grassDark: '#64b84a',
  coral: '#ff6b6b',
  cream: '#fff4e0',
  wood: '#c98a4b',
  woodDark: '#9a6233',
  woodLight: '#e8b77c',
  sun: '#ffd23f',
  navy: '#24395f',
  ink: '#1b1f2a',
  rock: '#b48a78',
  rockDark: '#8f6d63',
  pink: '#ff5fa2',
  mint: '#5ee6a8',
  sky: '#59b9ff',
  white: '#ffffff',
} as const;

const _c = new Color();
const _a = new Vector3();
const _b = new Vector3();
const _d = new Vector3();

/** Non-indexed copy with a uniform vertex colour; uv dropped so geometries merge cleanly. */
export function paint(geo: BufferGeometry, color: ColorRepresentation): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  g.deleteAttribute('uv');
  _c.set(color);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([_c.r, _c.g, _c.b], i * 3);
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return g;
}

/** Colour each triangle by a function of its centroid and face normal. */
export function paintFaces(
  geo: BufferGeometry,
  fn: (centroid: Vector3, normal: Vector3) => ColorRepresentation,
): BufferGeometry {
  const g = paint(geo, '#ffffff');
  const pos = g.attributes.position;
  const col = g.attributes.color as Float32BufferAttribute;
  const centroid = new Vector3();
  const normal = new Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    _a.fromBufferAttribute(pos, i);
    _b.fromBufferAttribute(pos, i + 1);
    _d.fromBufferAttribute(pos, i + 2);
    centroid.copy(_a).add(_b).add(_d).divideScalar(3);
    _d.sub(_a);
    normal.subVectors(_b, _a).cross(_d).normalize();
    _c.set(fn(centroid, normal));
    for (let k = 0; k < 3; k++) col.setXYZ(i + k, _c.r, _c.g, _c.b);
  }
  return g;
}

/** Randomly nudge vertices for a hand-made look (shared positions stay shared). */
export function jitter(geo: BufferGeometry, amount: number, rand: () => number): BufferGeometry {
  const pos = geo.attributes.position;
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let o = seen.get(key);
    if (!o) {
      o = [(rand() - 0.5) * amount, (rand() - 0.5) * amount, (rand() - 0.5) * amount];
      seen.set(key, o);
    }
    pos.setXYZ(i, pos.getX(i) + o[0], pos.getY(i) + o[1], pos.getZ(i) + o[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

export function merge(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('mergeGeometries failed: attribute mismatch');
  merged.computeBoundingSphere();
  return merged;
}

export function flatMaterial(opts: { emissive?: ColorRepresentation; emissiveIntensity?: number } = {}) {
  return new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.78,
    metalness: 0,
    emissive: opts.emissive ?? '#000000',
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
}
