import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { Course } from '../course';

export const WALL_HALF_HEIGHT = 1.6;
export const WALL_CENTER_Y = 0.6;
const WALL_HALF_THICKNESS = 0.6;

const _q = new Quaternion();
const Y = new Vector3(0, 1, 0);

/** Left/right channel edge points, `side` = -1 (left) or 1 (right). */
export function edgePoints(course: Course, side: -1 | 1, extra = 0): Vector3[] {
  return course.samples.map((s) =>
    s.position.clone().addScaledVector(s.right, side * (s.halfWidth + extra)),
  );
}

/**
 * Static, low-friction walls along both banks plus caps behind the start and
 * past the finish. Low friction lets the raft slide along a wall instead of
 * sticking to it.
 */
export function createCourseColliders(world: RAPIER.World, course: Course): RAPIER.RigidBody {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const addBox = (center: Vector3, yaw: number, hx: number) => {
    _q.setFromAxisAngle(Y, yaw);
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, WALL_HALF_HEIGHT, WALL_HALF_THICKNESS)
        .setTranslation(center.x, WALL_CENTER_Y, center.z)
        .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
        .setFriction(0.05)
        .setRestitution(0.25),
      body,
    );
  };

  for (const side of [-1, 1] as const) {
    // Offset outward by the half thickness so the inner face sits on the edge.
    const pts = edgePoints(course, side, WALL_HALF_THICKNESS);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      // Box local x runs along the segment.
      const yaw = Math.atan2(-dz, dx);
      addBox(new Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2), yaw, len / 2 + 0.35);
    }
  }

  // End caps across the channel.
  for (const s of [course.samples[0], course.samples[course.samples.length - 1]]) {
    const yaw = Math.atan2(-s.right.z, s.right.x);
    addBox(s.position, yaw, s.halfWidth + 1.5);
  }
  return body;
}
