/**
 * Shared, mutable state between the React UI and the 3D character.
 * The UI writes; the render loop reads every frame. No re-renders involved.
 */
export const aria = {
  /** a screen point (client px) the character should look at instead of the cursor */
  focus: null as { x: number; y: number } | null,
  /** 0 neutral, 1 delighted (wide smile, raised brows) */
  joy: 0,
  /** set to performance.now() to trigger a nod */
  nodAt: -Infinity,
  /** set to performance.now() to trigger a wink */
  winkAt: -Infinity,
}
