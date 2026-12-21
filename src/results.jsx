import React, { useEffect, useMemo, useRef, useState } from 'react';
import { engine, S, STATUS_ICON_IDS } from './engine';
import { sfx } from './audio';
import {
  eventImg,
  statusImg,
  uiImg,
  logoImg,
  Block,
  Heading,
  ProgressBanner,
  SecretTag,
  useNow,
  fmtClock,
} from './ui';

const ICON_SET = new Set(STATUS_ICON_IDS);
const ROT = [-1.4, 1.1, -0.7, 1.5, -1.1, 0.8, -1.6, 0.6, -0.9, 1.2];

function sendOpenPanel(detail) {
  window.dispatchEvent(new CustomEvent('ta-open-panel', { detail }));
}

/* ------------------------------------------------------------------ */
/* Discussion phase (120 s, no finger button)                          */
/* ------------------------------------------------------------------ */
export function VoteStartScreen() {
  const now = useNow(200);
  const remaining = engine.deadline ? Math.max(0, (engine.deadline - now) / 1000) : 0;
  const history = engine.playerOrder;
  return (
    <div className="screen vote-start-screen">
      <Heading>DISCUSSION PHASE</Heading>
      <div className="vote-start-content">
        <Block className="vote-info-card">{S.VoteInfoText}</Block>
        <Block className="vote-history-card">
          <div className="mini-banner">Operations</div>
          <div className="history-scroll">
            {history.map((p, i) => {
              const ev = p.getLastEvent();
              if (!ev) return null;
              const hidden = !!ev.Hidden;
              return (
                <button
                  type="button"
                  className="history-row"
                  key={p.playerName}
                  onClick={() => {
                    sfx('page', 0.35);
                    sendOpenPanel({ type: 'ops', selected: hidden ? 'Hidden' : ev.ID, game: true });
                  }}
                >
                  <img src={eventImg(hidden ? 'Hidden' : ev.ID)} alt="" draggable="false" />
                  <span className="history-names">
                    <b>- {p.playerName}</b>
                    <em>
                      {i + 1}. {hidden ? S.HiddenEventTitle : ev.Name.replace(/\n/g, ' ')}
                    </em>
                  </span>
                </button>
              );
            })}
          </div>
        </Block>
      </div>
      <div className="vote-start-clock">
        <img className="vote-clock-img" src={uiImg('clock')} alt="" draggable="false" />
        <div className="vote-clock-timer">{fmtClock(remaining)}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Accusation guard (30 s)                                             */
/* ------------------------------------------------------------------ */
export function VoteGuardScreen() {
  const active = engine.activePlayer;
  return (
    <div className="screen guard-screen vote-guard-screen">
      <Heading>{active?.playerName || ''}</Heading>
      <div className="vote-guard-banner">
        <Block dark>ACCUSATION TIME</Block>
      </div>
      <img className="vote-guard-image" src={uiImg('Accusation')} alt="" draggable="false" />
      <Block className="guard-instructions vote-guard-text">{S.VoteGuardText}</Block>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Vote results reveal                                                 */
/* ------------------------------------------------------------------ */
export function VoteResultsScreen() {
  const started = !engine.canContinueVoteResults;
  const [phase, setPhase] = useState('intro');
  const [ranking, setRanking] = useState([]);
  const [floating, setFloating] = useState(null);
  const [slips, setSlips] = useState(0);
  const startedRef = useRef(false);
  const timersRef = useRef([]);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      timersRef.current.forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    if (!started || startedRef.current) return;
    startedRef.current = true;
    const rv = engine.state.voteReveal || { ballots: [], counts: new Map(), fastVotes: 0 };
    const counts = new Map();
    for (const p of rv.ballots) counts.set(p, (counts.get(p) || 0) + 1);
    const order = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
    let ballots = [...rv.ballots];
    const winning = order[0];
    let removed = 0;
    if (winning) {
      ballots = ballots.filter((p) => {
        if (p === winning && removed < rv.fastVotes) {
          removed++;
          return false;
        }
        return true;
      });
    }
    // shuffle
    for (let i = 0; i < ballots.length; i++) {
      const j = i + Math.floor(Math.random() * (ballots.length - i));
      [ballots[i], ballots[j]] = [ballots[j], ballots[i]];
    }
    for (let i = 0; i < rv.fastVotes; i++) ballots.unshift(winning);
    ballots.reverse();

    const schedule = (fn, delay) => {
      const id = setTimeout(() => {
        if (aliveRef.current) fn();
      }, delay);
      timersRef.current.push(id);
    };

    setPhase('reveal');
    sfx('whooshSmall', 0.3);
    setSlips(ballots.length);
    schedule(() => sfx('page', 0.3), 120);

    let t = 420;
    let fastIndex = ballots.length - rv.fastVotes;
    ballots.forEach((player, idx) => {
      const voteCount = idx + 1;
      const isFast = voteCount <= fastIndex;
      const isSpecialSlow = voteCount === ballots.length && fastIndex === ballots.length - 1;
      const dur = isFast ? 110 : isSpecialSlow ? 760 : 360;
      schedule(() => {
        setFloating({ name: player.playerName, key: idx });
        sfx('tick', 0.3);
      }, t);
      const revealAt = t + dur - 70;
      schedule(() => {
        setRanking((prev) => {
          const next = prev.map((r) => ({ ...r }));
          const found = next.find((r) => r.player === player);
          if (found) found.score += 1;
          else next.push({ player, score: 1, key: player.playerName });
          next.sort((a, b) => b.score - a.score);
          return next;
        });
        sfx('tap', 0.45);
      }, revealAt);
      t += dur + 30;
    });
    // end
    schedule(
      () => {
        sfx('ding', 0.35);
        engine.finishVoteReveal();
      },
      t + 520
    );
  }, [started]);

  return (
    <div className={`screen vote-results-screen ${started ? 'is-revealing' : ''}`}>
      <Heading>RESULTS</Heading>
      {!started && (
        <img className="vote-results-image" src={uiImg('handcuffs')} alt="" draggable="false" />
      )}
      {started && (
        <div className="results-area">
          <div className={`ranking-list ${ranking.length > 6 ? 'ranking-list--dense' : ''}`}>
            {ranking.map((r, i) => (
              <div
                className={`ranking-row ${i === 0 && phase === 'done' ? 'is-top' : ''}`}
                key={r.key}
                style={{ ['--rot']: `${ROT[i % ROT.length]}deg` }}
              >
                <span className="ranking-shadow" />
                <span className="ranking-card">
                  <span className="ranking-name">{r.player.playerName}</span>
                  <span className="ranking-score">{r.score}</span>
                </span>
              </div>
            ))}
          </div>
          {slips > 0 && (
            <div className="ballot-pile" aria-hidden="true">
              {Array.from({ length: Math.min(slips, 9) }).map((_, i) => (
                <span key={i} style={{ ['--i']: i, ['--rot']: `${ROT[(i + 3) % ROT.length] * 2}deg` }} />
              ))}
            </div>
          )}
          {floating && (
            <div className="ballot-float" key={floating.key}>
              <span>{floating.name}</span>
            </div>
          )}
        </div>
      )}
      <Block className="results-instructions">
        Put the device where everyone can see it before continuing.
      </Block>
      {!started && <ProgressBanner text="Press to reveal vote results" />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Player result reveal                                                */
/* ------------------------------------------------------------------ */
export function PlayerResultScreen() {
  const data = engine.state.playerResult;
  const killed = data?.killed || null;
  const activeStatusData = data?.activeStatusData || [];
  const otherStatusData = data?.otherStatusData || [];
  const [banners, setBanners] = useState([]);
  const [isRed, setIsRed] = useState(!!data?.isRed);
  const [flipping, setFlipping] = useState(true);
  const [winner, setWinner] = useState(null);
  const [logoShrunk, setLogoShrunk] = useState(false);
  const [othersShown, setOthersShown] = useState(0);
  const timersRef = useRef([]);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    const schedule = (fn, delay) => {
      const id = setTimeout(() => {
        if (aliveRef.current) fn();
      }, delay);
      timersRef.current.push(id);
    };
    let t = 0;
    let red = !!data?.isRed;
    let bannerId = 0;
    const addBanner = (text, kind = 'status') => {
      setBanners((prev) => [
        ...prev,
        { id: bannerId++, text, kind, rot: ROT[bannerId % ROT.length] },
      ]);
    };
    schedule(() => setFlipping(false), 760);
    t = 480;
    if (killed) {
      schedule(() => {
        addBanner(S.WorkedFor, 'inbetween');
        sfx('page', 0.3);
      }, t);
      t += 1250;
      if (activeStatusData.length > 0) {
        schedule(() => {
          addBanner(S.KilledStatusChange, 'inbetween');
          sfx('page', 0.3);
        }, t);
        t += 850;
        activeStatusData.forEach((st) => {
          schedule(() => {
            addBanner(String(st.Name || st.ID).toUpperCase(), 'status');
            sfx('stamp', 0.35);
            if (st.FlipFaction) {
              red = !red;
              setIsRed(red);
              setFlipping(true);
              setTimeout(() => {
                if (aliveRef.current) setFlipping(false);
              }, 650);
            }
          }, t);
          t += 950;
        });
      }
    }
    t += 500;
    schedule(() => {
      setWinner(data?.winnerKey || 'RedWins');
      setLogoShrunk(true);
      sfx('gavel', 0.4);
    }, t);
    t += 150;
    otherStatusData.forEach((_, i) => {
      schedule(() => {
        setOthersShown(i + 1);
        sfx('tap', 0.4);
      }, t);
      t += 780;
    });
    t += 600;
    schedule(() => {
      engine.setPlayerResultReady(true);
    }, t);
    return () => {
      aliveRef.current = false;
      timersRef.current.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const winnerText = winner ? S[winner] : '';

  return (
    <div className="screen player-result-screen">
      <div className="pr-title">
        <Block className="pr-name">{data?.title || ''}</Block>
        <Block dark className="pr-sub">
          {S.ImprisonedBanner}
        </Block>
      </div>

      <div className={`pr-banners ${banners.length > 3 ? 'pr-banners--many' : ''}`}>
        {banners.map((b) => (
          <Block
            key={b.id}
            className={`pr-banner ${b.kind === 'status' ? 'pr-banner--status' : 'pr-banner--inbetween'}`}
            style={{ ['--rot']: `${b.rot}deg` }}
          >
            {b.text}
          </Block>
        ))}
      </div>

      <div className={`pr-logo ${logoShrunk ? 'is-shrunk' : ''} ${flipping ? 'is-flipping' : ''}`}>
        {killed ? (
          <img
            key={isRed ? 'red' : 'blue'}
            className="pr-logo-img"
            src={uiImg(isRed ? 'redTeam' : 'blueTeam')}
            alt=""
            draggable="false"
          />
        ) : (
          <img className="pr-logo-img pr-logo-img--both" src={logoImg('logosTogether')} alt="" draggable="false" />
        )}
        {killed && <img className="pr-bars" src={uiImg('imprisoned')} alt="" draggable="false" />}
      </div>

      {winner && (
        <div className="pr-winner-wrap">
          <Block dark={winner === 'RedWins'} className={`pr-winner ${winner === 'BlueWins' ? 'pr-winner--blue' : ''}`}>
            {winnerText}
          </Block>
        </div>
      )}

      {othersShown > 0 && (
        <div className={`pr-others ${otherStatusData.length > 3 ? 'pr-others--many' : ''}`}>
          {otherStatusData.slice(0, othersShown).map((o, i) => (
            <div
              key={i}
              className={`pr-other ${o.won ? 'is-won' : 'is-lost'}`}
              style={{ ['--rot']: `${ROT[(i + 5) % ROT.length] * 0.6}deg` }}
            >
              <span className="pr-other-shadow" />
              <span className="pr-other-card">
                <span className="pr-other-text">
                  <b>{o.playerName}</b>
                  <em>{o.winCondition}</em>
                </span>
                <span className="pr-other-result">{o.result}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      {engine.playerResultReady && <ProgressBanner text="Press to continue to end screen" />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* End screen                                                          */
/* ------------------------------------------------------------------ */
function EndRow({ player, delay }) {
  const isBlue = player.playerFaction === 'Blue';
  const statuses = player.StatusEffects.filter((t) => ICON_SET.has(t));
  return (
    <div
      className={`end-row ${isBlue ? 'end-row--blue' : 'end-row--red'}`}
      style={{ animationDelay: `${delay}ms`, ['--rot']: `${ROT[player.playerName.length % ROT.length] * 0.5}deg` }}
    >
      <span className="end-row-shadow" />
      <span className="end-row-card">
        <img className="end-row-logo" src={logoImg(isBlue ? 'blue-logo' : 'red-logo')} alt="" draggable="false" />
        <span className="end-row-name">{player.playerName}</span>
        <span className="end-row-status">
          {statuses.map((tag, i) => (
            <button
              key={`${tag}-${i}`}
              type="button"
              className="end-status-btn"
              aria-label={tag}
              onClick={(e) => {
                e.stopPropagation();
                sfx('tap', 0.3);
                sendOpenPanel({ type: 'reference', selected: tag === 'SwapTarget' ? 'Swap' : tag });
              }}
            >
              <img src={statusImg(tag)} alt="" draggable="false" />
            </button>
          ))}
        </span>
      </span>
    </div>
  );
}

function RestartHoldButton() {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const progressRef = useRef(0);
  const rafRef = useRef(null);
  const lastRef = useRef(0);
  const firedRef = useRef(false);

  const loop = (now) => {
    const dt = Math.min(80, now - (lastRef.current || now));
    lastRef.current = now;
    if (holdingRef.current) progressRef.current += dt / 1600;
    else progressRef.current -= (dt / 1600) * 0.9;
    progressRef.current = Math.max(0, Math.min(1, progressRef.current));
    setProgress(progressRef.current);
    if (holdingRef.current && progressRef.current >= 1 && !firedRef.current) {
      firedRef.current = true;
      holdingRef.current = false;
      setHolding(false);
      progressRef.current = 0;
      setProgress(0);
      sfx('stampUp', 0.35);
      engine.open('register');
      return;
    }
    if (holdingRef.current || progressRef.current > 0.001) rafRef.current = requestAnimationFrame(loop);
    else {
      rafRef.current = null;
      lastRef.current = 0;
    }
  };
  const start = (e) => {
    e.preventDefault();
    try {
      if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    holdingRef.current = true;
    firedRef.current = false;
    setHolding(true);
    sfx('stamp', 0.3);
    if (!rafRef.current) {
      lastRef.current = performance.now();
      rafRef.current = requestAnimationFrame(loop);
    }
  };
  const stop = () => {
    holdingRef.current = false;
    setHolding(false);
  };
  const r = 92;
  const c = 2 * Math.PI * r;
  return (
    <div className={`restart-wrap ${holding ? 'is-holding' : ''}`}>
      <div className="restart-label">Restart Game</div>
      <div
        className="restart-btn"
        onPointerDown={start}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        role="button"
        aria-label="Restart Game"
      >
        <img className="restart-icon" src={uiImg('playAgainMenuIcon_0_sprite')} alt="" draggable="false" />
        <svg className="restart-ring" viewBox="0 0 200 200">
          <circle cx="100" cy="100" r={r} fill="none" stroke="rgba(27,11,5,0.25)" strokeWidth="10" />
          <circle
            cx="100"
            cy="100"
            r={r}
            fill="none"
            stroke="#722c0d"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - progress)}
            transform="rotate(-90 100 100)"
          />
        </svg>
      </div>
    </div>
  );
}

export function EndScreen() {
  const data = engine.state.end || { winners: [], losers: [] };
  const [ready, setReady] = useState(false);
  const totalRows = data.winners.length + data.losers.length;
  useEffect(() => {
    const id = setTimeout(() => setReady(true), 700 + (totalRows + 2) * 120);
    return () => clearTimeout(id);
  }, [totalRows]);
  if (!data.winners) return null;
  let order = 0;
  const nextDelay = () => 420 + (order++) * 120;
  return (
    <div className="screen end-screen">
      <div className="end-scroll">
        <div className="end-spacer" style={{ animationDelay: `${nextDelay()}ms` }}>
          <Block dark>WINNERS</Block>
        </div>
        {data.winners.map((p) => (
          <EndRow key={p.playerName} player={p} delay={nextDelay()} />
        ))}
        <div className="end-spacer end-spacer--losers" style={{ animationDelay: `${nextDelay()}ms` }}>
          <Block dark>LOSERS</Block>
        </div>
        {data.losers.map((p) => (
          <EndRow key={p.playerName} player={p} delay={nextDelay()} />
        ))}
        <div className="end-bottom-space" />
      </div>
      {ready && <RestartHoldButton />}
    </div>
  );
}
