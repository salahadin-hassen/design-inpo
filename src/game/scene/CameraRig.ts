import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

const _desired = new Vector3();
const _look = new Vector3();

export type CameraMode = 'follow' | 'orbit';

/**
 * High chase camera built for a shared raft. It follows the COURSE direction
 * rather than the raft's heading, so when the crew spins the raft you see it
 * spin, and all four crew members and their push arrows stay readable from
 * above. Speed widens the view a little; impacts shake it.
 */
export class CameraRig {
  readonly camera: PerspectiveCamera;
  mode: CameraMode = 'orbit';
  private yaw = 0;
  private orbit = 0;
  private shake = 0;
  private punch = 0;
  private readonly lookAt = new Vector3();
  private readonly focus = new Vector3();
  private initialised = false;
  private aspect = 1;

  constructor(aspect: number) {
    this.camera = new PerspectiveCamera(50, aspect, 0.1, 2000);
    this.aspect = aspect;
  }

  addShake(amount: number): void {
    this.shake = Math.min(1, this.shake + amount);
  }

  /** A quick zoom-in kick for squad blasts. */
  addPunch(amount: number): void {
    this.punch = Math.min(1, this.punch + amount);
  }

  /** Jump straight to the follow position (after a respawn or restart). */
  snap(target: Vector3, courseYaw: number): void {
    this.yaw = courseYaw;
    this.focus.copy(target);
    this.place(1, 1);
    this.initialised = true;
  }

  update(dt: number, target: Vector3, courseYaw: number, velocity: Vector3): void {
    if (!this.initialised) this.snap(target, courseYaw);
    const diff = Math.atan2(Math.sin(courseYaw - this.yaw), Math.cos(courseYaw - this.yaw));
    this.yaw += diff * (1 - Math.exp(-1.8 * dt));
    // Lead the target slightly in the direction of travel.
    _look.copy(target).addScaledVector(velocity, 0.18);
    this.focus.lerp(_look, 1 - Math.exp(-6 * dt));

    if (this.mode === 'orbit') {
      this.orbit += dt * 0.2;
      // Showcase from the front so the crew's faces are visible.
      const a = this.yaw + Math.sin(this.orbit) * 0.75;
      _desired.set(target.x + Math.sin(a) * 10.5, target.y + 5.6, target.z + Math.cos(a) * 10.5);
      this.camera.position.lerp(_desired, 1 - Math.exp(-2 * dt));
      // Nudge the view so the raft sits a little right of centre, between the menu panels.
      const dx = target.x - this.camera.position.x;
      const dz = target.z - this.camera.position.z;
      const len = Math.hypot(dx, dz) || 1;
      // Screen-right in the world is (-dz, dx); looking left of the raft moves it right on screen.
      _look.set(target.x + (dz / len) * 0.8, target.y + 0.6, target.z - (dx / len) * 0.8);
      this.lookAt.lerp(_look, 1 - Math.exp(-6 * dt));
    } else {
      this.place(1 - Math.exp(-5 * dt), 1 - Math.exp(-8 * dt));
    }

    const s = this.shake;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    this.punch = Math.max(0, this.punch - dt * 2.5);
    const jitter = s * s * 0.45;
    this.camera.lookAt(
      this.lookAt.x + (Math.random() - 0.5) * jitter,
      this.lookAt.y + (Math.random() - 0.5) * jitter,
      this.lookAt.z + (Math.random() - 0.5) * jitter,
    );

    const speed = Math.hypot(velocity.x, velocity.z);
    // Narrow windows need a wider vertical FOV to keep the whole raft in view.
    const base = this.aspect < 1 ? 62 : 48;
    const fov = base + Math.min(speed, 16) * 0.35 - this.punch * 6;
    const nextFov = MathUtils.damp(this.camera.fov, fov, 5, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.01) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize(aspect: number): void {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private place(posBlend: number, lookBlend: number): void {
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const t = this.focus;
    _desired.set(t.x - fx * 9.4, t.y + 7.6, t.z - fz * 9.4);
    this.camera.position.lerp(_desired, posBlend);
    // Aim well ahead so the crew can see what is coming and call it out;
    // the raft sits in the lower half, clear of the crew deck.
    _look.set(t.x + fx * 7, t.y - 0.4, t.z + fz * 7);
    this.lookAt.lerp(_look, lookBlend);
  }
}
