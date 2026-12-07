/** All raft handling numbers in one place. SI-ish units, gravity is arcade-strong. */
export const GRAVITY = -15;

/** The raft is a round inflatable swim ring: same in every direction, no keel. */
export const RAFT = {
  mass: 120,
  /** collider radius: the ring plus the crew hanging on around it */
  radius: 1.9,
  /** radius of the solid disc whose inertia the ring handles like (the ring itself, not the crew) */
  inertiaRadius: 1.45,
  halfHeight: 0.22,
  borderRadius: 0.12,
  /** local float points around the ring where buoyancy is applied */
  floatPoints: Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return [Math.sin(a) * 1.3, -0.3, Math.cos(a) * 1.3] as const;
  }) as ReadonlyArray<readonly [number, number, number]>,
  /** N per metre of submersion, per float point */
  buoyancyStiffness: 1250,
  buoyancyDamping: 165,
  maxSubmersion: 0.9,

  /** forward water drag: linear + quadratic (per unit mass) */
  dragLinear: 0.35,
  dragQuadratic: 0.045,
  /** water resistance to spinning (1/s), scaled by yaw inertia */
  yawDrag: 1.3,

  /** self-righting spring and damping (1/s², 1/s) */
  rightingStiffness: 11,
  rightingDamping: 3.2,

  linearDamping: 0.05,
  angularDamping: 0.35,
  maxSpeed: 32,
} as const;

const SEAT_R = 1.18;
const D = SEAT_R * Math.SQRT1_2;

/**
 * The crew: every seat is a thruster at a real point on the ring.
 * Raft-local frame: +z is the ring's "front" (where the pennant points),
 * +x is its left, +y is up. Seats sit on the tube at 45° around the ring.
 */
export const CREW_TUNING = {
  /** seat positions [x, z]: front-left, front-right, back-left, back-right */
  seats: [
    [D, D],
    [-D, D],
    [D, -D],
    [-D, -D],
  ] as ReadonlyArray<readonly [number, number]>,
  /** how fast the push frame (screen/course "up") follows the course, 1/s */
  frameFollow: 2.5,
  /** height above the centre of mass where pushes act: blasts tip the raft */
  pushHeight: 0.3,
  /**
   * m/s² of acceleration when the WHOLE active crew pushes the same way.
   * Each seat contributes its share, so a lone pusher among four gives a
   * quarter of this, off-centre.
   */
  tootAccel: 10,
  /** Butt heat: push too long and you overheat, and push weakly until you rest. */
  heat: {
    /** seconds of full pushing from cold to overheated */
    upTime: 6,
    /** seconds of rest to cool from fully hot to cold */
    coolTime: 2.5,
    /** an overheated butt works again once it has cooled to this */
    recoverAt: 0.35,
    /** push strength while overheated (fraction of normal) */
    overheatedPush: 0.35,
    /** blast power while overheated (fraction of normal) */
    overheatedBlast: 0.5,
    /** heat added by a blast: base plus per unit of power */
    blastHeat: 0.1,
    blastHeatPerPower: 0.15,
  },
  blast: {
    /** seconds of holding to reach full pressure */
    chargeTime: 0.7,
    /** power of an instant tap, as a fraction of full */
    minPower: 0.35,
    cooldown: 1.3,
    /** m/s of velocity change when the whole crew blasts at full power, before sync bonus */
    kick: 8,
    /** upward share of each blast impulse (the raft hops) */
    lift: 0.18,
    /** blasts within this many seconds of each other count as one squad blast */
    syncWindow: 0.35,
    /** extra impulse per additional synchronised crew member */
    syncBonus: 0.3,
  },
  helper: {
    /** spin-rate to counter-push gain */
    gain: 0.9,
    /** how much of a helper's push can go to stopping a spin */
    authority: 0.8,
    deadband: 0.15,
  },
} as const;
