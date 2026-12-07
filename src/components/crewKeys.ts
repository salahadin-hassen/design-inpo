import { LAYOUT_LABELS } from '../game/input/KeyboardInput';

/** Display labels for each seat's same-keyboard controls (matches PLAYER_LAYOUTS). */
export const CREW_KEYS = LAYOUT_LABELS;

/** What a gamepad's controls are called on screen. */
export const PAD_KEYS = { push: 'Left stick', blast: 'Ⓐ', reset: 'Ⓨ', join: 'Ⓐ' } as const;
