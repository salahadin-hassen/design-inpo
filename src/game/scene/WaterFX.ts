import {
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import type { Course, CurrentZone } from '../course';
import { createWhirlpoolMesh } from '../entities/ObstacleMeshes';

/**
 * Makes moving water readable: chevrons that flow along each current (you
 * can see which way and how hard it pushes) and spinning whirlpool spirals.
 */

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const UP = new Vector3(0, 1, 0);

interface Streak {
  zone: CurrentZone;
  /** 0..1 position across the zone (lateral for along/against, along-course for left/right) */
  a: number;
  /** 0..1 starting progress along the flow */
  t: number;
  speed: number;
}

function chevron(): ShapeGeometry {
  const s = new Shape();
  s.moveTo(-0.7, -0.35);
  s.lineTo(0, 0.35);
  s.lineTo(0.7, -0.35);
  s.lineTo(0.7, -0.05);
  s.lineTo(0, 0.65);
  s.lineTo(-0.7, -0.05);
  s.closePath();
  const g = new ShapeGeometry(s);
  g.rotateX(-Math.PI / 2); // lie flat; the point now aims at -z
  g.rotateY(Math.PI); // aim the point at +z
  return g;
}

/** Point on the water at course position u and lateral offset (metres, + = right). */
function coursePoint(course: Course, u: number, lateral: number, out: Vector3, dir?: Vector3): Vector3 {
  const n = course.samples.length - 1;
  const f = Math.min(n - 1e-6, Math.max(0, u * n));
  const i = Math.floor(f);
  const k = f - i;
  const a = course.samples[i];
  const b = course.samples[i + 1];
  out.lerpVectors(a.position, b.position, k);
  out.x += (a.right.x + (b.right.x - a.right.x) * k) * lateral;
  out.z += (a.right.z + (b.right.z - a.right.z) * k) * lateral;
  if (dir) dir.set(a.tangent.x + (b.tangent.x - a.tangent.x) * k, 0, a.tangent.z + (b.tangent.z - a.tangent.z) * k).normalize();
  return out;
}

export class WaterFX {
  readonly group = new Group();
  private readonly streaks: Streak[] = [];
  private readonly mesh: InstancedMesh;
  private readonly whirls: { mesh: Mesh; sense: number }[] = [];
  private readonly course: Course;
  private readonly flowDir = new Vector3();

  constructor(course: Course) {
    this.course = course;
    let seed = 11;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (const zone of course.currents) {
      const lengthM = (zone.u1 - zone.u0) * course.length;
      const widthM = zone.lat1 - zone.lat0;
      const count = Math.max(6, Math.round((lengthM * widthM) / 26));
      for (let i = 0; i < count; i++) this.streaks.push({ zone, a: rand(), t: rand(), speed: 0.9 + rand() * 0.3 });
    }
    const mat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, side: DoubleSide });
    this.mesh = new InstancedMesh(chevron(), mat, this.streaks.length);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.group.add(this.mesh);
    for (const w of course.whirlpools) {
      const mesh = createWhirlpoolMesh(w);
      this.group.add(mesh);
      this.whirls.push({ mesh, sense: w.sense });
    }
  }

  /** `flow` scales the visible speed (difficulty). */
  update(dt: number, flow: number): void {
    const c = this.course;
    this.streaks.forEach((st, i) => {
      const z = st.zone;
      const lengthM = (z.u1 - z.u0) * c.length;
      const widthM = z.lat1 - z.lat0;
      const along = z.dir === 'along' || z.dir === 'against';
      const span = along ? lengthM : widthM;
      // Faster currents stream faster: roughly the speed they would carry you.
      st.t = (st.t + (dt * z.accel * flow * st.speed * 1.3) / span) % 1;
      const forward = z.dir === 'along' || z.dir === 'right';
      const t = forward ? st.t : 1 - st.t;
      let u: number;
      let lat: number;
      if (along) {
        u = z.u0 + (z.u1 - z.u0) * t;
        lat = z.lat0 + 0.8 + (widthM - 1.6) * st.a;
      } else {
        u = z.u0 + (z.u1 - z.u0) * (0.05 + 0.9 * st.a);
        lat = z.lat0 + 0.8 + (widthM - 1.6) * t;
      }
      const hw = c.samples[Math.round(u * (c.samples.length - 1))].halfWidth - 0.6;
      coursePoint(c, u, Math.max(-hw, Math.min(hw, lat)), _p, this.flowDir);
      _p.y = 0.07;
      // Point the chevron the way the water flows.
      let yaw = Math.atan2(this.flowDir.x, this.flowDir.z);
      if (z.dir === 'against') yaw += Math.PI;
      else if (z.dir === 'right') yaw -= Math.PI / 2;
      else if (z.dir === 'left') yaw += Math.PI / 2;
      // Fade in and out at the ends of the loop.
      const fade = Math.min(1, Math.min(st.t, 1 - st.t) * 6);
      _q.setFromAxisAngle(UP, yaw);
      _s.setScalar(0.4 + 0.6 * fade);
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    for (const w of this.whirls) w.mesh.rotation.y += dt * 1.6 * w.sense * flow;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    for (const w of this.whirls) {
      w.mesh.geometry.dispose();
      (w.mesh.material as MeshBasicMaterial).dispose();
    }
  }
}
