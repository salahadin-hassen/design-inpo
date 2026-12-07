import type { Gate } from '../course';

interface XZ {
  x: number;
  z: number;
}

/**
 * True when moving from `prev` to `curr` crosses the gate line in the forward
 * direction, within the gate's width. Crossing backwards never counts.
 */
export function crossesGate(gate: Gate, prev: XZ, curr: XZ, margin = 1): boolean {
  const { position: p, forward: f, right: r } = gate;
  const before = (prev.x - p.x) * f.x + (prev.z - p.z) * f.z;
  const after = (curr.x - p.x) * f.x + (curr.z - p.z) * f.z;
  if (!(before < 0 && after >= 0)) return false;
  // Lateral position where the path meets the gate line.
  const t = before / (before - after);
  const x = prev.x + (curr.x - prev.x) * t;
  const z = prev.z + (curr.z - prev.z) * t;
  const lateral = (x - p.x) * r.x + (z - p.z) * r.z;
  return Math.abs(lateral) <= gate.halfWidth + margin;
}
