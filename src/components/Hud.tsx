import { CREW } from '../game/crewRoster';
import type { HudState, SeatHud } from '../game/store';
import { CREW_KEYS } from './crewKeys';
import { formatTime } from './format';

interface Props {
  hud: HudState;
  onPause(): void;
  onToggleMute(): void;
}

const RING = 2 * Math.PI * 21;

export function Hud({ hud, onPause, onToggleMute }: Props) {
  const racing = hud.phase === 'racing';
  return (
    <div className="hud">
      <div className="hud__top">
        <div className="pill checkpoints" aria-label={`Checkpoints ${hud.checkpointsPassed} of ${hud.checkpointCount}`}>
          {Array.from({ length: hud.checkpointCount }, (_, i) => (
            <span key={i} className={i < hud.checkpointsPassed ? 'cp cp--done' : i === hud.checkpointsPassed ? 'cp cp--next' : 'cp'} />
          ))}
          <span className="cp-flag" aria-hidden="true">⚑</span>
        </div>
        <div className="pill timer" role="timer" aria-live="off">
          {formatTime(hud.elapsed)}
        </div>
        <div className="hud__buttons">
          <button type="button" className="icon-btn" onClick={onToggleMute} aria-label={hud.muted ? 'Unmute sound' : 'Mute sound'} aria-pressed={hud.muted}>
            {hud.muted ? <SpeakerOff /> : <SpeakerOn />}
          </button>
          <button type="button" className="icon-btn" onClick={onPause} aria-label="Pause">
            <PauseIcon />
          </button>
        </div>
      </div>

      {hud.phase === 'countdown' && hud.countdown > 0 && (
        <>
          <div className="countdown" key={`cd${hud.countdown}`} aria-live="assertive">
            {hud.countdown}
          </div>
        </>
      )}
      {racing && hud.elapsed < 0.9 && (
        <div className="countdown countdown--go" aria-live="assertive">
          Push!
        </div>
      )}

      {hud.squad && (
        <div key={`squad${hud.squad.id}`} className={`squad squad--${hud.squad.count}`} role="status">
          <span className="squad__label">Squad blast</span>
          <span className="squad__count">×{hud.squad.count}</span>
        </div>
      )}

      {hud.section && racing && (
        <div key={`sec${hud.section.id}`} className="section-banner" role="status">
          <span className="section-banner__num">{hud.section.index}</span>
          <span className="section-banner__name">{hud.section.name}</span>
        </div>
      )}

      {hud.toast && (
        <div key={`toast${hud.toast.id}`} className={`toast toast--${hud.toast.tone}`} role="status">
          {hud.toast.text}
        </div>
      )}

      {racing && hud.stuck && (
        <div className="stuck" role="status">
          Stuck? Push the other way, or any player can reset
        </div>
      )}

      <div className="crew-deck" aria-label="Crew">
        <span className="crew-deck__bow" aria-hidden="true">Crew</span>
        {hud.seats.map((seat, i) => (
          <SeatCard key={CREW[i].kind} index={i} seat={seat} />
        ))}
      </div>
    </div>
  );
}

function SeatCard({ index, seat }: { index: number; seat: SeatHud }) {
  const member = CREW[index];
  const keys = CREW_KEYS[index];
  const ready = seat.cooldown === 0;
  const fill = seat.charge > 0 ? seat.charge : 1 - seat.cooldown;
  const controls = seat.keys ?? keys;
  const role = seat.overheated
    ? 'Overheated! Let go'
    : seat.role === 'player'
      ? `P${index + 1} · ${seat.device === 'gamepad' ? '🎮 ' : ''}${controls.push} · ${controls.blast}`
      : seat.role === 'helper'
        ? seat.distracted
          ? 'Helper · distracted!'
          : 'Helper'
        : `Press ${keys.join} or Ⓐ to join`;
  const label = `${member.name} the ${member.species}, ${seat.role}${seat.charge > 0 ? `, pressure ${Math.round(seat.charge * 100)}%` : ready ? ', blast ready' : ', recharging'}, butt heat ${Math.round(seat.heat * 100)}%${seat.overheated ? ', overheated' : ''}`;
  return (
    <div
      className={[
        'seat-card',
        `seat-card--${seat.role}`,
        seat.charge > 0 ? 'seat-card--charging' : '',
        seat.blasting ? 'seat-card--blast' : '',
        seat.overheated ? 'seat-card--overheated' : '',
      ].join(' ')}
      style={{ '--seat': member.color } as React.CSSProperties}
      aria-label={label}
    >
      <svg className="seat-card__ring" viewBox="0 0 50 50" aria-hidden="true">
        <circle cx="25" cy="25" r="21" className="seat-card__track" />
        <circle
          cx="25"
          cy="25"
          r="21"
          className={seat.charge > 0 ? 'seat-card__fill seat-card__fill--charge' : ready ? 'seat-card__fill seat-card__fill--ready' : 'seat-card__fill'}
          strokeDasharray={`${fill * RING} ${RING}`}
        />
        <text x="25" y="30" textAnchor="middle" className="seat-card__initial">
          {member.species[0]}
        </text>
      </svg>
      <span className="seat-card__text">
        <strong>{member.name}</strong>
        <span className="seat-card__role">{role}</span>
        {seat.role !== 'passenger' && (
          <span className="heat" aria-hidden="true">
            <span className="heat__fill" style={{ width: `${Math.round(seat.heat * 100)}%` }} />
          </span>
        )}
      </span>
      <PushCompass x={seat.pushX} z={seat.pushZ} seatX={seat.seatX} seatZ={seat.seatZ} />
    </div>
  );
}

/**
 * The ring seen from above, screen-up: a dot shows where this crew member sits
 * right now (the ring spins), the arrow shows which way they are pushing.
 */
function PushCompass({ x, z, seatX, seatZ }: { x: number; z: number; seatX: number; seatZ: number }) {
  const mag = Math.hypot(x, z);
  // Push-frame +x is left: screen left is negative x.
  const sx = -seatX * 9;
  const sy = -seatZ * 9;
  const dx = sx - x * 9;
  const dy = sy - z * 9;
  return (
    <svg className="compass" viewBox="-17 -17 34 34" aria-hidden="true">
      <circle cx="0" cy="0" r="9" className="compass__raft" />
      {mag > 0.1 && <line x1={sx} y1={sy} x2={dx} y2={dy} className="compass__arrow" />}
      {mag > 0.1 && <circle cx={dx} cy={dy} r="2.6" className="compass__tip" />}
      <circle cx={sx} cy={sy} r="4" className="compass__seat" />
    </svg>
  );
}

const SpeakerOn = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const SpeakerOff = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9v6h4l5 4V5L8 9H4z" />
    <path d="M16.5 9.5l5 5m0-5l-5 5" fill="none" strokeWidth="2" strokeLinecap="round" />
  </svg>
);
const PauseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="6" y="5" width="4" height="14" rx="1.5" />
    <rect x="14" y="5" width="4" height="14" rx="1.5" />
  </svg>
);
