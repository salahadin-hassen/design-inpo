import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { mulberry32, type Course, type ObstaclePlacement, type Whirlpool } from '../course';
import { PALETTE, jitter, merge, paint, paintFaces } from '../scene/geometry';
import {
  BUMPER_RADIUS,
  BUOY_RADIUS,
  GATE_HALF,
  LOG_HALF_LENGTH,
  LOG_RADIUS,
  PILLAR_RADIUS,
  SLIDER_HALF,
  SWEEPER_HUB_RADIUS,
  TURNSTILE_HUB_RADIUS,
  URCHIN_RADIUS,
  gateHalfLength,
  sweeperArmHalfLength,
  turnstileArmHalfLength,
} from './obstacleBodies';

/**
 * Meshes for each obstacle kind. Moving obstacles are positioned every frame
 * from interpolated physics poses; static ones are placed once.
 */

function buoyGeometry(variant: number): BufferGeometry {
  const a = variant % 2 ? PALETTE.sun : PALETTE.coral;
  const ball = paintFaces(new SphereGeometry(BUOY_RADIUS, 10, 8), (c) =>
    Math.abs(c.y) < BUOY_RADIUS * 0.28 ? PALETTE.white : a,
  );
  const pole = paint(new CylinderGeometry(0.05, 0.05, 0.7, 5), PALETTE.navy);
  pole.translate(0, BUOY_RADIUS + 0.3, 0);
  const lamp = paint(new IcosahedronGeometry(0.12, 0), PALETTE.sun);
  lamp.translate(0, BUOY_RADIUS + 0.7, 0);
  return merge([ball, pole, lamp]);
}

function pillarGeometry(seed: number): BufferGeometry {
  const rand = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  let y = -1.5;
  let r = PILLAR_RADIUS + 0.15;
  for (let i = 0; i < 3; i++) {
    const h = 1.5 + rand() * 0.7;
    const g = new CylinderGeometry(r * 0.85, r, h, 7, 1);
    jitter(g, 0.18, rand);
    g.rotateY(rand() * Math.PI);
    g.translate((rand() - 0.5) * 0.15, y + h / 2, (rand() - 0.5) * 0.15);
    parts.push(paintFaces(g, (_c, n) => (n.y > 0.6 ? PALETTE.grass : i % 2 ? PALETTE.rock : PALETTE.rockDark)));
    y += h - 0.1;
    r *= 0.82;
  }
  const tuft = paint(new IcosahedronGeometry(0.45, 0), PALETTE.grassDark);
  tuft.scale(1, 0.6, 1);
  tuft.translate(0, y + 0.05, 0);
  parts.push(tuft);
  return merge(parts);
}

function bumperGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const stem = paint(new CylinderGeometry(BUMPER_RADIUS * 0.75, BUMPER_RADIUS, 2.4, 10), PALETTE.cream);
  stem.translate(0, 0, 0);
  const cap = new SphereGeometry(BUMPER_RADIUS + 0.55, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  cap.scale(1, 0.75, 1);
  cap.translate(0, 1.15, 0);
  parts.push(stem, paint(cap, PALETTE.pink));
  const rand = mulberry32(7);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rand() * 0.4;
    const tilt = 0.5 + rand() * 0.6;
    const dot = paint(new IcosahedronGeometry(0.2, 0), PALETTE.white);
    dot.scale(1, 0.4, 1);
    const R = BUMPER_RADIUS + 0.55;
    dot.translate(Math.cos(a) * Math.sin(tilt) * R, 1.15 + Math.cos(tilt) * R * 0.75, Math.sin(a) * Math.sin(tilt) * R);
    parts.push(dot);
  }
  const ring = paint(new CylinderGeometry(BUMPER_RADIUS + 0.05, BUMPER_RADIUS + 0.05, 0.3, 12), PALETTE.coral);
  ring.translate(0, 0.25, 0);
  parts.push(ring);
  return merge(parts);
}

function sweeperGeometry(halfWidth: number): BufferGeometry {
  const L = sweeperArmHalfLength(halfWidth);
  const parts: BufferGeometry[] = [];
  const hub = paintFaces(new CylinderGeometry(SWEEPER_HUB_RADIUS, SWEEPER_HUB_RADIUS * 1.1, 4.2, 10, 6), (c) =>
    Math.floor((c.y + 3) / 0.7) % 2 ? PALETTE.sun : PALETTE.navy,
  );
  hub.translate(0, 0.6, 0);
  const top = paint(new CylinderGeometry(0.3, SWEEPER_HUB_RADIUS, 0.5, 10), PALETTE.coral);
  top.translate(0, 2.95, 0);
  const arm = paintFaces(new CylinderGeometry(0.42, 0.42, L * 2, 8, 10), (c) =>
    Math.abs(c.y) > L - 1.2 ? (Math.floor(c.y / 0.4) % 2 ? PALETTE.coral : PALETTE.white) : PALETTE.wood,
  );
  arm.rotateZ(Math.PI / 2);
  arm.translate(0, 0.45, 0);
  parts.push(hub, top, arm);
  for (const s of [-1, 1]) {
    const cap = paint(new CylinderGeometry(0.46, 0.46, 0.1, 8), '#f6d7a8');
    cap.rotateZ(Math.PI / 2);
    cap.translate(s * L, 0.45, 0);
    parts.push(cap);
  }
  return merge(parts);
}

function sliderGeometry(): BufferGeometry {
  const { x, y, z } = SLIDER_HALF;
  const parts: BufferGeometry[] = [];
  const deck = paintFaces(new BoxGeometry(x * 2, y * 2, z * 2, 10, 1, 1), (c, n) =>
    n.y > 0.5 ? (Math.floor((c.x + x) / 0.52) % 2 ? PALETTE.sun : PALETTE.ink) : PALETTE.woodDark,
  );
  parts.push(deck);
  for (const s of [-1, 1]) {
    const barrel = paintFaces(new CylinderGeometry(0.38, 0.38, 0.9, 9), (c) =>
      Math.abs(c.y) > 0.3 ? PALETTE.cream : '#ff8c42',
    );
    barrel.translate(s * (x - 0.5), y + 0.45, 0);
    parts.push(barrel);
  }
  return merge(parts);
}

function turnstileGeometry(halfWidth: number): BufferGeometry {
  const L = turnstileArmHalfLength(halfWidth);
  const parts: BufferGeometry[] = [];
  const hub = paintFaces(new CylinderGeometry(TURNSTILE_HUB_RADIUS, TURNSTILE_HUB_RADIUS * 1.1, 3.6, 12, 5), (c) =>
    Math.floor((c.y + 3) / 0.7) % 2 ? PALETTE.mint : PALETTE.navy,
  );
  hub.translate(0, 0.5, 0);
  const top = paint(new SphereGeometry(TURNSTILE_HUB_RADIUS, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), PALETTE.coral);
  top.translate(0, 2.3, 0);
  parts.push(hub, top);
  for (const rot of [0, Math.PI / 2]) {
    const arm = paintFaces(new CylinderGeometry(0.4, 0.4, L * 2, 8, 12), (c) =>
      Math.abs(c.y) > L - 1.4 ? (Math.floor(c.y / 0.45) % 2 ? PALETTE.coral : PALETTE.white) : PALETTE.navy,
    );
    arm.rotateZ(Math.PI / 2);
    arm.rotateY(rot);
    arm.translate(0, 0.45, 0);
    parts.push(arm);
    for (const sgn of [-1, 1]) {
      const ball = paint(new SphereGeometry(0.5, 10, 8), PALETTE.sun);
      ball.translate(Math.cos(rot) * sgn * L, 0.45, -Math.sin(rot) * sgn * L);
      parts.push(ball);
    }
  }
  return merge(parts);
}

/** The lock's barrier: a long hazard-striped float that rises out of the water. */
function gateGeometry(halfWidth: number): BufferGeometry {
  const L = gateHalfLength(halfWidth);
  const parts: BufferGeometry[] = [];
  const bar = paintFaces(new BoxGeometry(L * 2, GATE_HALF.y * 2, GATE_HALF.z * 2, Math.round(L * 2), 3, 1), (c, n) => {
    if (n.y > 0.5) return PALETTE.ink;
    return Math.floor((c.x + c.y * 0.9 + 100) / 0.9) % 2 ? PALETTE.sun : PALETTE.ink;
  });
  parts.push(bar);
  // Rubber fender along the top.
  const fender = paint(new CylinderGeometry(0.22, 0.22, L * 2, 8), '#ff8c42');
  fender.rotateZ(Math.PI / 2);
  fender.translate(0, GATE_HALF.y, 0);
  parts.push(fender);
  return merge(parts);
}

function urchinGeometry(seed: number): BufferGeometry {
  const rand = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const body = paint(new SphereGeometry(URCHIN_RADIUS * 0.78, 16, 12), '#5b2a86');
  parts.push(body);
  const n = 46;
  for (let i = 0; i < n; i++) {
    // Fibonacci sphere directions, jittered.
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996 + rand() * 0.3;
    const dir = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (dir.y < -0.45) continue; // below the waterline
    const len = 0.55 + rand() * 0.3;
    const spike = paint(new ConeGeometry(0.09, len, 5), i % 3 ? '#7d3cb5' : '#ff5fa2');
    spike.rotateX(Math.PI / 2); // point along +z
    spike.translate(0, 0, URCHIN_RADIUS * 0.7 + len / 2);
    spike.lookAt(dir); // then turn +z onto this spike's direction
    parts.push(spike);
  }
  // Googly eyes: it's grumpy, not evil.
  for (const sx of [-1, 1]) {
    const w = paint(new SphereGeometry(0.17, 10, 8), PALETTE.white);
    w.translate(sx * 0.26, 0.35, URCHIN_RADIUS * 0.66);
    const p = paint(new SphereGeometry(0.08, 8, 6), PALETTE.ink);
    p.translate(sx * 0.26, 0.33, URCHIN_RADIUS * 0.66 + 0.12);
    parts.push(w, p);
  }
  return merge(parts);
}

function logGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const bark = paintFaces(new CylinderGeometry(LOG_RADIUS, LOG_RADIUS, LOG_HALF_LENGTH * 2 + LOG_RADIUS, 10, 4), (c) =>
    Math.abs(c.y) > LOG_HALF_LENGTH + LOG_RADIUS * 0.45 ? PALETTE.woodLight : (Math.floor((c.y + 10) * 2.2) % 3 ? PALETTE.woodDark : PALETTE.wood),
  );
  bark.rotateZ(Math.PI / 2);
  parts.push(bark);
  const stub = paint(new CylinderGeometry(0.12, 0.16, 0.5, 6), PALETTE.woodDark);
  stub.rotateZ(-0.6);
  stub.translate(0.5, LOG_RADIUS + 0.12, 0);
  const leaf = paint(new SphereGeometry(0.16, 8, 6), PALETTE.grassDark);
  leaf.scale(1.4, 0.5, 1);
  leaf.translate(0.72, LOG_RADIUS + 0.36, 0);
  parts.push(stub, leaf);
  return merge(parts);
}

/** Bank-side lamp posts for a lock, plus a dotted float line marking where it rises. */
function gateMarkerGeometry(halfWidth: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const sgn of [-1, 1]) {
    const post = paintFaces(new CylinderGeometry(0.16, 0.2, 3.2, 8, 4), (c) => (Math.floor((c.y + 3) / 0.5) % 2 ? PALETTE.sun : PALETTE.ink));
    post.translate(sgn * (halfWidth + 0.9), 1.4, 0);
    const cap = paint(new CylinderGeometry(0.5, 0.5, 0.18, 12), PALETTE.ink);
    cap.translate(sgn * (halfWidth + 0.9), 3.05, 0);
    parts.push(post, cap);
  }
  return merge(parts);
}

/** A line of floats across the river where the lock rises; lit with its signal colour. */
function gateFloatsGeometry(halfWidth: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let x = -halfWidth + 0.7; x <= halfWidth - 0.7; x += 1.4) {
    const f = new SphereGeometry(0.22, 10, 6);
    f.scale(1, 0.5, 1);
    f.translate(x, 0.05, -0.9);
    parts.push(f);
  }
  return merge(parts);
}

/** A rocky island with a sandy beach and a couple of palms, from the course's island spine. */
export function createIslandMesh(course: Course, material: Material): Mesh {
  const rand = mulberry32(4242);
  const parts: BufferGeometry[] = [];
  course.islandSpine.forEach(({ position, radius }, i) => {
    const sand = paint(new CylinderGeometry(radius + 0.5, radius + 0.9, 0.5, 10), PALETTE.sand);
    sand.translate(position.x, -0.05, position.z);
    parts.push(sand);
    const h = 1.2 + rand() * 1.6 * Math.min(1, radius / 2);
    const rock = new CylinderGeometry(radius * 0.7, radius, h, 7, 1);
    jitter(rock, 0.22, rand);
    rock.rotateY(rand() * Math.PI);
    rock.translate(position.x, h / 2 - 0.2, position.z);
    parts.push(paintFaces(rock, (_c, n) => (n.y > 0.6 ? PALETTE.grass : i % 2 ? PALETTE.rock : PALETTE.rockDark)));
    if (i % 6 === 3) {
      const trunk = paint(new CylinderGeometry(0.14, 0.22, 4, 6), PALETTE.woodDark);
      trunk.rotateZ((rand() - 0.5) * 0.4);
      trunk.translate(position.x, h + 1.6, position.z);
      parts.push(trunk);
      for (let k = 0; k < 5; k++) {
        const leaf = paint(new SphereGeometry(0.9, 6, 4), k % 2 ? PALETTE.grass : PALETTE.grassDark);
        leaf.scale(1.6, 0.18, 0.5);
        const a = (k / 5) * Math.PI * 2;
        leaf.rotateY(-a);
        leaf.translate(position.x + Math.cos(a) * 0.9, h + 3.5, position.z + Math.sin(a) * 0.9);
        parts.push(leaf);
      }
    }
  });
  const mesh = new Mesh(merge(parts), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A whirlpool's spiral on the water surface; spin it every frame. */
export function createWhirlpoolMesh(w: Whirlpool): Mesh {
  const g = new RingGeometry(0.2, w.radius, 64, 8);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z) / w.radius;
    const a = Math.atan2(z, x);
    const arms = Math.sin(a * 3 + r * 9 * w.sense);
    const foam = Math.pow(0.5 + 0.5 * arms, 3) * Math.min(1, (1 - r) * 5) * Math.min(1, r * 3);
    // Bright foam arms over deep water, near-black in the eye.
    const deep = 0.25 + 0.75 * r;
    colors.push(0.02 * deep + foam * 0.95, 0.22 * deep + foam * 0.95, 0.38 * deep + foam);
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  const m = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false, side: DoubleSide });
  const mesh = new Mesh(g, m);
  mesh.position.set(w.position.x, 0.05, w.position.z);
  mesh.renderOrder = 5;
  return mesh;
}

export interface GateLamp {
  id: number;
  material: MeshStandardMaterial;
}

export interface ObstacleView {
  placement: ObstaclePlacement;
  object: Object3D;
}

export function createObstacleViews(placements: ObstaclePlacement[], material: Material): {
  group: Group;
  views: ObstacleView[];
  lamps: GateLamp[];
} {
  const group = new Group();
  const lamps: GateLamp[] = [];
  const shared = new Map<string, BufferGeometry>();
  const geometryFor = (key: string, build: () => BufferGeometry) => {
    let g = shared.get(key);
    if (!g) {
      g = build();
      shared.set(key, g);
    }
    return g;
  };

  const views = placements.map((p) => {
    let geo: BufferGeometry;
    switch (p.kind) {
      case 'buoy':
        geo = geometryFor(`buoy${p.id % 2}`, () => buoyGeometry(p.id));
        break;
      case 'pillar':
        geo = pillarGeometry(100 + p.id);
        break;
      case 'bumper':
        geo = geometryFor('bumper', bumperGeometry);
        break;
      case 'sweeper':
        geo = sweeperGeometry(p.halfWidth);
        break;
      case 'slider':
        geo = geometryFor('slider', sliderGeometry);
        break;
      case 'turnstile':
        geo = turnstileGeometry(p.halfWidth);
        break;
      case 'popGate': {
        geo = gateGeometry(p.halfWidth);
        // Static lamp posts and float line, plus the lamps that show its state.
        const marker = new Mesh(gateMarkerGeometry(p.halfWidth), material);
        marker.position.copy(p.position);
        marker.rotation.y = p.yaw;
        marker.castShadow = true;
        group.add(marker);
        const lampMat = new MeshStandardMaterial({ color: '#3cff6a', emissive: '#3cff6a', emissiveIntensity: 1.2, roughness: 0.3 });
        for (const sgn of [-1, 1]) {
          const lamp = new Mesh(new SphereGeometry(0.42, 14, 10), lampMat);
          lamp.position.set(sgn * (p.halfWidth + 0.9), 3.45, 0);
          marker.add(lamp);
          const halo = new Mesh(new TorusGeometry(0.5, 0.06, 6, 20), lampMat);
          halo.position.copy(lamp.position);
          halo.rotation.x = Math.PI / 2;
          marker.add(halo);
        }
        const floats = new Mesh(gateFloatsGeometry(p.halfWidth), lampMat);
        marker.add(floats);
        lamps.push({ id: p.id, material: lampMat });
        break;
      }
      case 'urchin':
        geo = urchinGeometry(300 + p.id);
        break;
      case 'log':
        geo = geometryFor('log', logGeometry);
        break;
    }
    const mesh = new Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.copy(p.position);
    mesh.rotation.y = p.yaw;
    group.add(mesh);
    return { placement: p, object: mesh as Object3D };
  });
  return { group, views, lamps };
}
