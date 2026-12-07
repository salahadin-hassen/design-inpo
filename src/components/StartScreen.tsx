import { SECTIONS } from '../game/course';
import { CREW, SEAT_LABELS } from '../game/crewRoster';
import { DIFFICULTIES, DIFFICULTY_ORDER, type Difficulty } from '../game/difficulty';
import type { SeatHud } from '../game/store';
import { CREW_KEYS, PAD_KEYS } from './crewKeys';
import { formatTime } from './format';

interface Props {
  bestTime: number | null;
  playerCount: number;
  seats: SeatHud[];
  difficulty: Difficulty;
  onDifficulty(d: Difficulty): void;
  onStart(): void;
}

export function StartScreen({ bestTime, playerCount, seats, difficulty, onDifficulty, onStart }: Props) {
  return (
    <div className="screen screen--start">
      <section className="start-copy" aria-labelledby="title">
        <p className="eyebrow">Coral Run · {SECTIONS.length} sections</p>
        <h1 id="title" className="logo"><span>Splash</span><span>Squad</span></h1>
        <p className="lede">
          Four critters, one swim ring, no engine. Each of you pushes from your own spot on the ring with gas
          power. Push together and you fly. Push apart and you spin.
        </p>
        <ul className="howto">
          <li><b>Push</b> with your stick or keys: up is up the course. You push from <em>your spot</em> on the ring, so off-centre pushes <b>spin</b> it.</li>
          <li><b>Hold</b> blast to build pressure, <b>release</b> to fart. Release together for a <b>Squad Blast</b>. Push too long and your butt <b>overheats</b>.</li>
          <li>Time the <b>locks</b>, beat the <b>whirlpools</b> together, dodge the <b>urchins</b>, pick a lane at <b>the Fork</b>.</li>
        </ul>
        <div className="difficulty" role="radiogroup" aria-label="Difficulty">
          {DIFFICULTY_ORDER.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={d === difficulty}
              className={`difficulty__opt${d === difficulty ? ' difficulty__opt--on' : ''}`}
              onClick={() => onDifficulty(d)}
            >
              <strong>{DIFFICULTIES[d].label}</strong>
              <span>{DIFFICULTIES[d].blurb}</span>
            </button>
          ))}
        </div>
        <div className="start-row">
          <button type="button" className="btn btn--primary" onClick={onStart} autoFocus>
            Launch the raft
          </button>
          <span className="hint">or press <kbd className="key key--wide">Enter</kbd> / <kbd className="key key--wide">Start</kbd></span>
        </div>
        {bestTime !== null && (
          <p className="best">
            {DIFFICULTIES[difficulty].label} {playerCount > 1 ? 'squad' : 'solo'} record <strong>{formatTime(bestTime)}</strong>
          </p>
        )}
      </section>

      <aside className="crew-board" aria-labelledby="crew-title">
        <h2 id="crew-title">Who's aboard?</h2>
        <p className="crew-board__hint">
          {playerCount === 1
            ? 'Playing solo: the other three are AI helpers who copy your lead.'
            : `${playerCount} players aboard. Empty seats ride along as passengers.`}{' '}
          Join with any key in a row, or <b>Ⓐ</b> on a gamepad.
        </p>
        <ul className="seat-list">
          {CREW.map((member, index) => {
            const seat = seats[index];
            const role = seat?.role ?? (index === 0 ? 'player' : 'helper');
            const taken = !!seat?.device;
            const keys = seat?.keys ?? CREW_KEYS[index];
            return (
              <li className={`seat seat--${role}${taken ? ' seat--taken' : ''}`} key={member.kind} style={{ '--seat': member.color } as React.CSSProperties}>
                <span className="seat__badge" aria-hidden="true">{member.species[0]}</span>
                <span className="seat__who">
                  <span className="seat__name">{member.name} <small>the {member.species}</small></span>
                  <span className="seat__bio">{SEAT_LABELS[index]} · {member.bio}</span>
                </span>
                <span className="seat__status">
                  {taken ? `P${index + 1} ${seat?.device === 'gamepad' ? '🎮' : '⌨️'}` : role === 'helper' ? 'AI' : 'Free'}
                </span>
                <span className="seat__keys" aria-label={taken ? `Push ${keys.push}; blast ${keys.blast}; reset ${keys.reset}` : `Join with ${CREW_KEYS[index].join} or gamepad ${PAD_KEYS.join}`}>
                  {taken ? (
                    <>
                      <span>{keys.push}</span><b>{keys.blast}</b><b>{keys.reset}</b>
                    </>
                  ) : (
                    <span className="seat__join">Join: {CREW_KEYS[index].push} or {PAD_KEYS.join}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="crew-board__foot">
          Pick your critter: <b>left/right</b> in your row or on the stick. Leave: your <b>reset</b> key or <b>Ⓑ</b>. Esc / Start pauses.
        </p>
      </aside>
    </div>
  );
}
