import { CREW } from '../game/crewRoster';
import { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from '../game/difficulty';
import type { HudState } from '../game/store';
import { formatTime } from './format';

interface Props {
  hud: HudState;
  onRetry(): void;
  onMenu(): void;
  onDifficulty(d: Difficulty): void;
}

const MEDAL_LABEL = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' } as const;

export function FinishScreen({ hud, onRetry, onMenu, onDifficulty }: Props) {
  const time = hud.finishTime ?? hud.elapsed;
  const r = hud.results;
  const d = r?.difficulty ?? hud.difficulty;
  const medals = DIFFICULTIES[d].medals;
  const next = r?.medal === 'gold' ? null : r?.medal === 'silver' ? medals[0] : r?.medal === 'bronze' ? medals[1] : medals[2];
  let prev = 0;
  return (
    <div className="screen screen--center" role="dialog" aria-modal="true" aria-labelledby="finish-title">
      <section className="card card--dialog card--finish">
        <p className="eyebrow">
          Coral Run · {DIFFICULTIES[d].label} · {r && r.players > 1 ? `${r.players}-player squad` : 'solo with helpers'}
        </p>
        <div className="finish-head">
          {r?.medal && (
            <span className={`medal medal--${r.medal}`} role="img" aria-label={`${MEDAL_LABEL[r.medal]} medal`}>
              {MEDAL_LABEL[r.medal][0]}
            </span>
          )}
          <h2 id="finish-title" className="finish-time">
            {formatTime(time)}
          </h2>
        </div>
        <p className="finish-sub">
          {hud.newBest ? (
            <span className="badge badge--best">New record!</span>
          ) : (
            hud.bestTime !== null && <span className="badge">Record {formatTime(hud.bestTime)} · +{formatTime(time - hud.bestTime)}</span>
          )}
          {next !== null && <span className="badge badge--goal">Next medal under {formatTime(next)}</span>}
        </p>

        {r && (
          <>
            <ul className="awards" aria-label="Crew awards">
              {r.awards.map((a) => (
                <li key={a.seat} className="award" style={{ '--seat': CREW[a.seat].color } as React.CSSProperties}>
                  <span className="award__badge" aria-hidden="true">{CREW[a.seat].species[0]}</span>
                  <span className="award__text">
                    <strong>{a.title}</strong>
                    <span>{CREW[a.seat].name} {a.line}</span>
                  </span>
                </li>
              ))}
            </ul>
            <dl className="team-stats">
              <div><dt>Best squad</dt><dd>{r.team.bestSquad >= 2 ? `×${r.team.bestSquad}` : '—'}</dd></div>
              <div><dt>Top speed</dt><dd>{Math.round(r.team.topSpeed * 3.6)} km/h</dd></div>
              <div><dt>Capsizes</dt><dd>{r.team.capsizes + r.team.overboards}</dd></div>
              <div><dt>Urchin stings</dt><dd>{r.team.stings}</dd></div>
              <div><dt>Whirlpools</dt><dd>{r.team.whirlpools}</dd></div>
              <div><dt>Bumps</dt><dd>{r.team.bumps}</dd></div>
            </dl>
          </>
        )}

        <details className="splits-box">
          <summary>Checkpoint splits</summary>
          <ol className="splits">
            {[...hud.splits, time].map((t, i) => {
              const leg = t - prev;
              prev = t;
              const last = i === hud.splits.length;
              return (
                <li key={i}>
                  <span>{last ? 'Finish' : `Checkpoint ${i + 1}`}</span>
                  <span className="splits__leg">+{formatTime(leg)}</span>
                  <strong>{formatTime(t)}</strong>
                </li>
              );
            })}
          </ol>
        </details>

        <div className="stack stack--row">
          <button type="button" className="btn btn--primary" onClick={onRetry} autoFocus>
            Race again
          </button>
          <button type="button" className="btn btn--ghost" onClick={onMenu}>
            Crew &amp; menu
          </button>
        </div>
        <div className="finish-diff" role="radiogroup" aria-label="Difficulty for the next run">
          {DIFFICULTY_ORDER.map((opt) => (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={opt === hud.difficulty}
              className={`chip${opt === hud.difficulty ? ' chip--on' : ''}`}
              onClick={() => onDifficulty(opt)}
            >
              {DIFFICULTIES[opt].label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
