import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  type Material,
} from 'three';
import { SPAWN_U, mulberry32, type Course, type Gate } from '../course';
import { PALETTE, flatMaterial, jitter, merge, paint, paintFaces } from '../scene/geometry';

const BANK_TOP = 1.35;
const BANK_WIDTH = 11;

/** A strip of quads between two polylines, as a non-indexed vertex-coloured geometry. */
function strip(a: Vector3[], b: Vector3[], colorA: string, colorB = colorA): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const ca = new Color(colorA);
  const cb = new Color(colorB);
  for (let i = 0; i < a.length - 1; i++) {
    const quad = [a[i], b[i], a[i + 1], b[i], b[i + 1], a[i + 1]];
    for (const v of quad) pos.push(v.x, v.y, v.z);
    const c = i % 2 ? ca : cb;
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function bankGeometry(course: Course, side: -1 | 1, rand: () => number): BufferGeometry {
  const at = (extra: number, y: number, wobble = 0) =>
    course.samples.map((s) => {
      const w = wobble ? (rand() - 0.5) * wobble : 0;
      return s.position
        .clone()
        .addScaledVector(s.right, side * (s.halfWidth + extra))
        .setY(y + w);
    });
  const base = at(0, -1.6);
  const lip = at(0, BANK_TOP);
  const topOuter = at(BANK_WIDTH, BANK_TOP + 0.3, 0.5);
  const beach = at(BANK_WIDTH + 6, 0.15);
  const under = at(BANK_WIDTH + 9, -1.5);
  // Winding order differs per side so faces point outward from the channel.
  const s = (p: Vector3[], q: Vector3[], c1: string, c2?: string) =>
    side === 1 ? strip(p, q, c1, c2) : strip(q, p, c1, c2);
  return merge([
    s(base, lip, PALETTE.sand, PALETTE.sandDark),
    s(lip, topOuter, PALETTE.grass, PALETTE.grassDark),
    s(topOuter, beach, PALETTE.sand, PALETTE.sandDark),
    s(beach, under, PALETTE.sandDark),
  ]);
}

/** Striped pool-noodle bumper rail running along the top inner edge of a bank. */
function railGeometry(course: Course, side: -1 | 1): BufferGeometry {
  const pts = course.samples.map((s) =>
    s.position.clone().addScaledVector(s.right, side * (s.halfWidth + 0.15)).setY(BANK_TOP + 0.25),
  );
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const segs = pts.length * 6; // short rings keep the stripe edges crisp
  const radial = 7;
  const tube = new TubeGeometry(curve, segs, 0.42, radial, false);
  const count = tube.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const a = new Color(PALETTE.coral);
  const b = new Color(PALETTE.cream);
  for (let i = 0; i < count; i++) {
    const ring = Math.floor(i / (radial + 1));
    const c = Math.floor(ring / 6) % 2 ? a : b;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  tube.setAttribute('color', new Float32BufferAttribute(colors, 3));
  tube.deleteAttribute('uv');
  return tube;
}

/** Soft foam line where the water meets each bank. */
function foamGeometry(course: Course, side: -1 | 1): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const edge = (s: (typeof course.samples)[number], d: number) =>
    s.position.clone().addScaledVector(s.right, side * (s.halfWidth - d)).setY(0.06);
  for (let i = 0; i < course.samples.length - 1; i++) {
    const s0 = course.samples[i];
    const s1 = course.samples[i + 1];
    const quad: [Vector3, number][] = [
      [edge(s0, 0), 0.85],
      [edge(s0, 1.6), 0],
      [edge(s1, 0), 0.85],
      [edge(s0, 1.6), 0],
      [edge(s1, 1.6), 0],
      [edge(s1, 0), 0.85],
    ];
    for (const [v, alpha] of quad) {
      pos.push(v.x, v.y, v.z);
      col.push(1, 1, 1, alpha);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  return g;
}

function bannerTexture(text: string, finish: boolean): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (finish) {
      const sq = 40;
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 1024 / sq; x++) {
          ctx.fillStyle = (x + y) % 2 ? '#1b1f2a' : '#ffffff';
          ctx.fillRect(x * sq, y * sq, sq, sq);
        }
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(250, 22, 524, 116);
    } else {
      ctx.fillStyle = '#fff4e0';
      ctx.fillRect(0, 0, 1024, 160);
      ctx.fillStyle = '#14b8c4';
      ctx.fillRect(0, 0, 1024, 18);
      ctx.fillRect(0, 142, 1024, 18);
    }
    ctx.fillStyle = '#1b1f2a';
    ctx.font = '900 92px "Arial Rounded MT Bold", ui-rounded, "Trebuchet MS", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 512, 84);
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export type GateStatus = 'upcoming' | 'next' | 'passed';

/** Arch over the channel; its posts and lamps change colour with race progress. */
export class GateView {
  readonly group = new Group();
  readonly gate: Gate;
  private readonly postMat: MeshStandardMaterial;
  private status: GateStatus = 'upcoming';

  constructor(gate: Gate, label: string, structureMat: Material) {
    this.gate = gate;
    const hw = gate.halfWidth + 1.2;
    this.postMat = new MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.6, emissive: '#000000' });
    for (const s of [-1, 1]) {
      const post = new Mesh(new CylinderGeometry(0.35, 0.45, 6.5, 8), this.postMat);
      post.position.set(s * hw, 2.6, 0);
      post.castShadow = true;
      this.group.add(post);
      const ball = new Mesh(new IcosahedronGeometry(0.6, 1), this.postMat);
      ball.position.set(s * hw, 6.1, 0);
      this.group.add(ball);
    }
    const beam = new Mesh(paint(new BoxGeometry(hw * 2, 0.45, 0.45), PALETTE.navy), structureMat);
    beam.position.set(0, 5.6, 0);
    beam.castShadow = true;
    this.group.add(beam);
    const tex = bannerTexture(label, gate.isFinish);
    const bannerMat = new MeshBasicMaterial({ map: tex, side: DoubleSide, fog: true });
    const bannerW = Math.min(hw * 2 - 1.5, 13);
    const banner = new Mesh(new PlaneGeometry(bannerW, bannerW * (160 / 1024)), bannerMat);
    banner.position.set(0, 4.75, 0);
    banner.rotation.y = Math.PI; // readable from the approach side
    this.group.add(banner);

    // Local +z is the gate's forward direction (local x then points left).
    this.group.position.copy(gate.position);
    this.group.rotation.y = Math.atan2(gate.forward.x, gate.forward.z);
    this.setStatus('upcoming', 0);
  }

  setStatus(status: GateStatus, time: number): void {
    if (status !== this.status || status === 'next') {
      const base = status === 'passed' ? PALETTE.mint : status === 'next' ? PALETTE.sun : '#f2f2f2';
      this.postMat.color.set(base);
      const glow = status === 'next' ? 0.25 + 0.2 * Math.sin(time * 5) : 0;
      this.postMat.emissive.set(status === 'next' ? PALETTE.sun : '#000000');
      this.postMat.emissiveIntensity = glow;
    }
    this.status = status;
  }
}

function palmGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < 4; i++) {
    const seg = paint(new CylinderGeometry(0.17 - i * 0.02, 0.21 - i * 0.02, 1.25, 6), i % 2 ? '#b07a4a' : '#9a6638');
    seg.rotateZ(-0.08 * i);
    seg.translate(x, y + 0.6, 0);
    parts.push(seg);
    x += 0.09 * i;
    y += 1.18;
  }
  for (let i = 0; i < 7; i++) {
    const leaf = paint(new ConeGeometry(0.42, 2.6, 4), i % 2 ? PALETTE.grass : PALETTE.grassDark);
    leaf.scale(1, 1, 0.25);
    leaf.translate(0, 1.3, 0);
    leaf.rotateX(1.15 + (i % 3) * 0.12);
    leaf.rotateY((i / 7) * Math.PI * 2);
    leaf.translate(x, y, 0);
    parts.push(leaf);
  }
  for (let i = 0; i < 3; i++) {
    const nut = paint(new IcosahedronGeometry(0.16, 0), '#6b4423');
    nut.translate(x + Math.cos(i * 2.1) * 0.2, y - 0.2, Math.sin(i * 2.1) * 0.2);
    parts.push(nut);
  }
  return merge(parts);
}

function rockGeometry(rand: () => number): BufferGeometry {
  const g = new IcosahedronGeometry(1, 0);
  jitter(g, 0.5, rand);
  g.scale(1, 0.65, 1);
  return paintFaces(g, (_c, n) => (n.y > 0.55 ? PALETTE.rock : PALETTE.rockDark));
}

function bushGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const [x, z, r] of [
    [0, 0, 0.8],
    [0.6, 0.2, 0.55],
    [-0.5, 0.3, 0.6],
  ]) {
    const b = paint(new IcosahedronGeometry(r, 0), PALETTE.grassDark);
    b.translate(x, r * 0.6, z);
    parts.push(b);
  }
  for (let i = 0; i < 4; i++) {
    const f = paint(new IcosahedronGeometry(0.13, 0), i % 2 ? PALETTE.pink : PALETTE.sun);
    f.translate(Math.cos(i * 1.6) * 0.6, 0.85 + (i % 2) * 0.2, Math.sin(i * 1.6) * 0.5);
    parts.push(f);
  }
  return merge(parts);
}

function islandGeometry(rand: () => number): BufferGeometry {
  const hill = new ConeGeometry(18 + rand() * 14, 14 + rand() * 18, 7, 2);
  jitter(hill, 3, rand);
  hill.translate(0, 6, 0);
  const g = paintFaces(hill, (c) => (c.y < 2 ? PALETTE.sand : c.y > 14 ? PALETTE.grassDark : PALETTE.grass));
  const beach = paint(new CylinderGeometry(26, 30, 2, 9), PALETTE.sand);
  beach.translate(0, -0.6, 0);
  return merge([g, beach]);
}

/** Everything static about the course: banks, rails, foam, gates, start line and scenery. */
export class CourseMeshes {
  readonly group = new Group();
  readonly gates: GateView[];
  private readonly foamMat: MeshBasicMaterial;

  constructor(course: Course) {
    const rand = mulberry32(2024);
    const mat = flatMaterial();

    for (const side of [-1, 1] as const) {
      const bank = new Mesh(bankGeometry(course, side, rand), mat);
      bank.receiveShadow = true;
      this.group.add(bank);
      const rail = new Mesh(
        railGeometry(course, side),
        new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, flatShading: false }),
      );
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.group.add(rail);
    }
    this.foamMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0.8 });
    for (const side of [-1, 1] as const) this.group.add(new Mesh(foamGeometry(course, side), this.foamMat));

    // Gates: checkpoints, then the finish.
    this.gates = course.gates.map((g) => {
      const label = g.isFinish ? 'FINISH' : `CHECKPOINT ${g.index + 1}`;
      const v = new GateView(g, label, mat);
      this.group.add(v.group);
      return v;
    });

    // Start line: a checkered strip floating on the water just ahead of the spawn.
    const start = course.frameAt(SPAWN_U + 6 / course.length);
    const lineGeo = paintFaces(new PlaneGeometry(start.halfWidth * 2, 1.2, 24, 2), (c) =>
      (Math.floor((c.x + 100) / (start.halfWidth / 12)) + Math.floor((c.y + 10) / 0.6)) % 2 ? PALETTE.ink : PALETTE.white,
    );
    lineGeo.rotateX(-Math.PI / 2);
    const startLine = new Mesh(lineGeo, new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    startLine.rotation.y = Math.atan2(start.tangent.x, start.tangent.z);
    startLine.position.copy(start.position).setY(0.08);
    startLine.receiveShadow = true;
    this.group.add(startLine);

    this.addScenery(course, rand, mat);
  }

  private addScenery(course: Course, rand: () => number, mat: Material): void {
    const palms: Matrix4[] = [];
    const rocks: Matrix4[] = [];
    const bushes: Matrix4[] = [];
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const onLand = (p: Vector3) => {
      const n = course.nearest(p);
      return Math.abs(n.lateral) > course.samples[n.index].halfWidth + 2;
    };
    for (let i = 0; i < course.samples.length; i += 3) {
      const s = course.samples[i];
      for (const side of [-1, 1]) {
        const d = s.halfWidth + 2.5 + rand() * (BANK_WIDTH - 4);
        const p = s.position.clone().addScaledVector(s.right, side * d).setY(BANK_TOP + 0.1);
        if (!onLand(p)) continue;
        const r = rand();
        q.setFromAxisAngle(up, rand() * Math.PI * 2);
        const scale = 0.8 + rand() * 0.6;
        m.compose(p, q, new Vector3(scale, scale, scale));
        if (r < 0.32) palms.push(m.clone());
        else if (r < 0.5) bushes.push(m.clone());
        else if (r < 0.62) rocks.push(m.clone());
      }
    }
    const instanced = (geo: BufferGeometry, list: Matrix4[]) => {
      const im = new InstancedMesh(geo, mat, Math.max(1, list.length));
      im.count = list.length;
      list.forEach((mx, i) => im.setMatrixAt(i, mx));
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
    };
    instanced(palmGeometry(), palms);
    instanced(bushGeometry(), bushes);
    instanced(rockGeometry(rand), rocks);

    // Distant islands ring the course.
    const centre = new Vector3(95, 0, 145);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2 + rand() * 0.3;
      const dist = 330 + rand() * 160;
      const island = new Mesh(islandGeometry(rand), mat);
      island.position.set(centre.x + Math.cos(a) * dist, -1, centre.z + Math.sin(a) * dist);
      island.rotation.y = rand() * Math.PI;
      this.group.add(island);
    }
  }

  update(time: number, nextGate: number, racing: boolean): void {
    this.gates.forEach((g, i) =>
      g.setStatus(i < nextGate ? 'passed' : i === nextGate && racing ? 'next' : 'upcoming', time),
    );
    this.foamMat.opacity = 0.65 + Math.sin(time * 1.8) * 0.15;
  }
}
