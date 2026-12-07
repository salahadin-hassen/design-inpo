import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { Engine } from '../game/Engine';
import type { Difficulty } from '../game/difficulty';
import { HudStore, type HudState } from '../game/store';

export interface GameActions {
  start(): void;
  toMenu(): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  setDifficulty(d: Difficulty): void;
}

function supportsWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Mounts the engine into `containerRef` and exposes HUD state plus commands. */
export function useGame(containerRef: RefObject<HTMLDivElement | null>): { hud: HudState; actions: GameActions } {
  const [store] = useState(() => new HudStore());
  const hud = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const engineRef = useRef<Engine | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!supportsWebGL()) {
      store.set({ phase: 'error', error: 'Your browser could not start WebGL, which this game needs. Try a current desktop Chrome, Firefox, Edge or Safari with hardware acceleration enabled.' });
      return;
    }
    let cancelled = false;
    Engine.create(el, store)
      .then((engine) => {
        if (cancelled) engine.dispose();
        else engineRef.current = engine;
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error(err);
        store.set({ phase: 'error', error: 'The game failed to start. Reload the page to try again.' });
      });
    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [containerRef, store]);

  const actions = useMemo<GameActions>(
    () => ({
      start: () => engineRef.current?.start(),
      toMenu: () => engineRef.current?.toMenu(),
      setPaused: (p) => engineRef.current?.setPaused(p),
      setMuted: (m) => engineRef.current?.setMuted(m),
      setDifficulty: (d) => engineRef.current?.setDifficulty(d),
    }),
    [],
  );
  return { hud, actions };
}
