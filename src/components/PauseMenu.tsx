interface Props {
  onResume(): void;
  onRestart(): void;
  onMenu(): void;
}

export function PauseMenu({ onResume, onRestart, onMenu }: Props) {
  return (
    <div className="screen screen--center screen--dim" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <section className="card card--dialog">
        <h2 id="pause-title" className="dialog-title">
          Catch your breath
        </h2>
        <p className="small">The race clock is stopped. Press Esc to jump back in.</p>
        <div className="stack">
          <button type="button" className="btn btn--primary" onClick={onResume} autoFocus>
            Resume
          </button>
          <button type="button" className="btn" onClick={onRestart}>
            Restart run
          </button>
          <button type="button" className="btn btn--ghost" onClick={onMenu}>
            Main menu
          </button>
        </div>
      </section>
    </div>
  );
}
