/**
 * Shared, mutable state between the React UI and the 3D character.
 * The UI writes; the render loop reads every frame. No re-renders involved.
 */
export const aria = {
  /** 0..1, how open the mouth should be right now (driven by the typewriter) */
  talk: 0,
  /** a screen point (client px) the character should look at instead of the cursor */
  focus: null as { x: number; y: number } | null,
  /** 0 neutral, 1 delighted (wide smile, raised brows) */
  joy: 0,
  /** set to performance.now() to trigger a nod */
  nodAt: -Infinity,
  /** set to performance.now() to trigger a wink */
  winkAt: -Infinity,
}

/** Mouth shape for a typed character: vowels open wide, spaces close. */
export function mouthFor(ch: string): number {
  if (!ch || /\s/.test(ch)) return 0.05
  if (/[aeiouAEIOU]/.test(ch)) return 0.8 + Math.random() * 0.2
  if (/[.,?!]/.test(ch)) return 0.05
  return 0.25 + Math.random() * 0.3
}
