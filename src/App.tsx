import { useRef } from 'react';
import { FinishScreen } from './components/FinishScreen';
import { Hud } from './components/Hud';
import { PauseMenu } from './components/PauseMenu';
import { StartScreen } from './components/StartScreen';
import { useGame } from './hooks/useGame';

export default function App() {
  const stageRef = useRef<HTMLDivElement>(null);
  const { hud, actions } = useGame(stageRef);
  const inRun = hud.phase === 'countdown' || hud.phase === 'racing';

  return (
    <main className="app">
      <div ref={stageRef} className="stage" />
      {hud.phase === 'loading' && (
        <div className="screen screen--center">
          <div className="card card--dialog loading" role="status">
            <span className="loading__bob" aria-hidden="true" />
            Inflating the raft…
          </div>
        </div>
      )}
      {hud.phase === 'error' && (
        <div className="screen screen--center">
          <section className="card card--dialog" role="alert">
            <h2 className="dialog-title">The raft hit a snag</h2>
            <p>{hud.error}</p>
            <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
              Reload
            </button>
          </section>
        </div>
      )}
      {hud.phase === 'menu' && (
        <StartScreen
          bestTime={hud.bestTime}
          playerCount={hud.playerCount}
          seats={hud.seats}
          difficulty={hud.difficulty}
          onDifficulty={actions.setDifficulty}
          onStart={actions.start}
        />
      )}
      {inRun && (
        <Hud hud={hud} onPause={() => actions.setPaused(true)} onToggleMute={() => actions.setMuted(!hud.muted)} />
      )}
      {inRun && hud.paused && (
        <PauseMenu onResume={() => actions.setPaused(false)} onRestart={actions.start} onMenu={actions.toMenu} />
      )}
      {hud.phase === 'finished' && <FinishScreen hud={hud} onRetry={actions.start} onMenu={actions.toMenu} onDifficulty={actions.setDifficulty} />}
    </main>
  );
}
