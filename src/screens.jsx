import React, { useEffect, useMemo, useRef, useState } from 'react';
import { engine, S, MAX_PLAYERS } from './engine';
import { sfx } from './audio';
import {
  asset,
  eventImg,
  statusImg,
  uiImg,
  logoImg,
  Block,
  Heading,
  ProgressBanner,
  SecretTag,
  ShareTag,
  PlayerTag,
  useNow,
  fmtClock,
} from './ui';

const ROT = [-1.4, 1.1, -0.7, 1.5, -1.1, 0.8, -1.6, 0.6, -0.9, 1.2];

export function PickerButtons({ style }) {
  const pk = engine.state.picker;
  if (!pk) return null;
  return (
    <div
      className={`picker-grid ${pk.list.length >= 7 ? 'picker-grid--dense' : ''}`}
      style={style}
    >
      {pk.list.map((p, i) => {
        const sel = pk.picked.includes(p);
        return (
          <button
            key={p.playerName}
            type="button"
            className={`pick-btn ${sel ? 'is-selected' : ''}`}
            style={{ ['--rot']: `${ROT[i % ROT.length]}deg` }}
            onClick={() => {
              sfx('tick', 0.35);
              engine.togglePick(p);
            }}
          >
            <span className="pick-btn-shadow" />
            <span className="pick-btn-card">{p.playerName}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Title                                                               */
/* ------------------------------------------------------------------ */
export function TitleScreen() {
  return (
    <div className="screen title-screen">
      <div className="title-logo">
        <Block className="title-word title-word--triple">Triple</Block>
        <Block className="title-word title-word--agent">Agent!</Block>
      </div>
      <img className="title-men" src={uiImg('twoMen')} alt="" draggable="false" />
      <div className="progress-banner title-progress">
        <Block className="progress-block">{S.TitleProgress}</Block>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Registration                                                        */
/* ------------------------------------------------------------------ */
export function RegisterScreen() {
  const entries = engine.registerEntries;
  const error = engine.state.errorText;
  const listRef = useRef(null);
  const lastIndex = entries.length - 1;
  const inputRefs = useRef([]);

  const handleChange = (i, value) => {
    const had = entries[i];
    engine.setRegisterEntry(i, value);
    if (!had && value.trim().length > 0) sfx('tap', 0.25);
  };

  return (
    <div className="screen register-screen">
      <Heading>Register 5-9 agents.</Heading>
      <div className="register-scroll" ref={listRef}>
        <div className="register-list">
          {entries.map((name, i) => (
            <div
              className={`player-entry ${name ? 'has-name' : ''} ${i === lastIndex ? 'is-last' : ''}`}
              key={i}
              style={{ ['--rot']: `${ROT[i % ROT.length] * 0.85}deg`, ['--shift']: `${(i % 2 === 0 ? 1 : -1) * (i % 3) * 10}px` }}
            >
              <div className="player-entry-shadow" />
              <div className="player-entry-card">
                <input
                  ref={(el) => (inputRefs.current[i] = el)}
                  className="player-input"
                  value={name}
                  placeholder="Agent name"
                  maxLength={18}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  onChange={(e) => handleChange(i, e.target.value)}
                  onBlur={() => engine.blurRegisterEntry(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (i === lastIndex && entries.length < MAX_PLAYERS) {
                        engine.setRegisterEntry(i, name);
                        inputRefs.current[i + 1]?.focus();
                      } else {
                        inputRefs.current[Math.min(i + 1, entries.length - 1)]?.focus();
                      }
                    }
                  }}
                />
                {name.length > 0 && (
                  <button
                    type="button"
                    className="player-clear"
                    aria-label="Remove player"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      sfx('tick', 0.3);
                      engine.removeRegisterEntry(i);
                    }}
                  >
                    <span />
                    <span />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
      {error && (
        <div className="register-error">
          <Block dark>{error}</Block>
        </div>
      )}
      <button
        type="button"
        className="register-settings-btn"
        onClick={() => {
          sfx('tap', 0.3);
          window.dispatchEvent(new CustomEvent('ta-open-settings'));
        }}
      >
        <img src={uiImg('rolesTabMan')} alt="" draggable="false" />
        <img src={uiImg('folder')} alt="" draggable="false" />
        GAME SETTINGS
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Mission briefing                                                    */
/* ------------------------------------------------------------------ */
export function BriefingScreen() {
  const text = engine.replacePlaceholders(S.StartInfoText);
  const redCount = engine.getRedCount();
  return (
    <div className="screen briefing-screen">
      <Heading>{S.StartInfoTitle}</Heading>
      <div className="briefing-scroll">
        <Block className="briefing-text">{text}</Block>
        <div className="briefing-teams">
          <Block className="team-card team-card--blue">
            <img src={uiImg('blueTeam')} alt="" draggable="false" />
            <div className="team-card-label">
              <span>The Service</span>
              <small>{engine.players.length - redCount} agents</small>
            </div>
          </Block>
          <Block className="team-card team-card--red">
            <img src={uiImg('redTeam')} alt="" draggable="false" />
            <div className="team-card-label">
              <span>VIRUS</span>
              <small>{redCount} double agents</small>
            </div>
          </Block>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Role guard (hand device to player, then press & hold)               */
/* ------------------------------------------------------------------ */
export function RoleGuardScreen() {
  const name = engine.activePlayer?.playerName || '';
  return (
    <div className="screen guard-screen">
      <Heading>{name}</Heading>
      <Block className="guard-instructions">{S.GuardScreenInstructions}</Block>
      <img className="guard-image" src={uiImg('passport')} alt="" draggable="false" />
      <Block className="guard-warning">{S.GuardScreenWarning}</Block>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Role briefing (secret)                                              */
/* ------------------------------------------------------------------ */
export function RoleScreen() {
  const active = engine.activePlayer;
  const role = engine.getPlayerRoleData(active);
  const isBlue = active.playerFaction === 'Blue';
  const special = role?.Special;
  const instructions = role?.Instructions || '';
  const others = useMemo(() => {
    if (isBlue) return [];
    const rp = engine.getRandomizedPlayerList();
    return rp.filter(
      (p) =>
        p !== active &&
        ((p.playerFaction === 'Red' && !p.hasStatusEffect('FakeBlue')) || p.hasStatusEffect('FakeRed'))
    );
  }, []);
  let othersText = '';
  let extras = '';
  if (!isBlue) {
    const redCount = engine.getRedCount();
    othersText = redCount === 3 ? S.RoleScreenRedCount2 : S.RoleScreenRedCount1;
    if (others.length === 0) extras = S.RoleScreenEmpty;
    else if (others.length > redCount - 1) extras = S.RoleScreenMore;
    else if (others.length < redCount - 1) extras = S.RoleScreenFewer;
  }

  return (
    <div className="screen role-screen">
      <div className="role-scroll">
        {isBlue ? (
          <>
            <img className="role-emblem" src={uiImg('blueTeam')} alt="" draggable="false" />
            <Block className="agency-heading">
              <span>{S.YouAreOnTheBlueTeam}</span>
              <img src={logoImg('blue-logo')} alt="" draggable="false" />
            </Block>
            {special && (
              <Block className="role-text">
                <b>{role.Name}:</b>
                <br />
                {special}
              </Block>
            )}
            <Block className="mission-card">{instructions}</Block>
            <Block className="mission-card mission-card--small">
              {engine.replacePlaceholders(S.MissionTextBlue2)}
            </Block>
            <Block className="mission-card mission-card--small">{S.MissionTextBlue3}</Block>
          </>
        ) : (
          <>
            <img className="role-emblem role-emblem--red" src={uiImg('redTeam')} alt="" draggable="false" />
            <Block className="agency-heading">
              <span>{S.YouAreOnTheRedTeam}</span>
              <img src={logoImg('red-logo')} alt="" draggable="false" />
            </Block>
            {special && (
              <Block className="role-text">
                <b>{role.Name}:</b>
                <br />
                {special}
              </Block>
            )}
            <Block className="mission-card">{instructions}</Block>
            <Block className="others-card">
              <div className="others-text">
                {othersText}
                {extras && (
                  <>
                    <br />
                    {extras}
                  </>
                )}
              </div>
              <div className="others-names">
                {others.map((p, i) => (
                  <div
                    className="other-name"
                    key={p.playerName}
                    style={{ ['--rot']: `${ROT[(i + 2) % ROT.length]}deg` }}
                  >
                    <span className="other-name-shadow" />
                    <span className="other-name-card">{p.playerName}</span>
                  </div>
                ))}
              </div>
            </Block>
          </>
        )}
      </div>
      <SecretTag name={active.playerName} />
      <ProgressBanner text={S.ProgressRole} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Operations phase intro                                              */
/* ------------------------------------------------------------------ */
export function EventStartScreen() {
  return (
    <div className="screen event-start-screen">
      <Heading dark className="heading--phase">
        Operations Phase
      </Heading>
      <Block className="tip-card event-start-tip">
        <span>
          You can look at which operations and roles are active in the tabs above. Opening the settings
          menu will pause the game.
        </span>
        <img src={uiImg('arrow-b_0_sprite')} alt="" draggable="false" />
      </Block>
      <Block className="event-start-block event-start-mid">{S.EventStart1}</Block>
      <Block className="event-start-block event-start-bot">{S.EventStart2}</Block>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Operation description (public read-aloud)                           */
/* ------------------------------------------------------------------ */
export function EventDescriptionScreen() {
  const ev = engine.currentEvent;
  const active = engine.activePlayer;
  const hidden = !!ev.Hidden;
  const title = hidden ? S.HiddenEventTitle : ev.Name.replace(/\n/g, ' ');
  const desc = engine.replacePlaceholders(
    hidden ? S.HiddenEventDescription : ev.Description
  );
  return (
    <div className="screen event-desc-screen">
      <Heading>{title}</Heading>
      <img
        className="event-desc-image"
        src={eventImg(hidden ? 'Hidden' : ev.ID)}
        alt=""
        draggable="false"
      />
      <div className="visibility-banner">
        <Block className="visibility-block">{S.ProgressEvent}</Block>
      </div>
      <Block className="event-desc-text">{desc}</Block>
      <PlayerTag name={active?.playerName} />
      <ProgressBanner text={S.Progress} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Waiting for next operation                                          */
/* ------------------------------------------------------------------ */
export function EventWaitingScreen() {
  const now = useNow(120);
  const remaining = engine.waitingDeadline ? Math.max(0, (engine.waitingDeadline - now) / 1000) : 0;
  const progress = Math.max(0, Math.min(1, 1 - remaining / 10));
  return (
    <div className="screen waiting-screen">
      <Heading className="heading--waiting">{S.EventWaitingTitle}</Heading>
      <div className="waiting-clock">
        <div className="scan-ring scan-ring--1" />
        <div className="scan-ring scan-ring--2" />
        <img className="waiting-clock-img" src={uiImg('clock')} alt="" draggable="false" />
        <img
          className="waiting-clock-arm"
          src={uiImg('bigClockHand-noMiddle')}
          alt=""
          draggable="false"
          style={{ transform: `rotate(${progress * 360}deg)` }}
        />
        <img className="waiting-clock-pin" src={uiImg('clockHandMiddle')} alt="" draggable="false" />
      </div>
      <Block className="waiting-text">{S.EventWaitingInstructions}</Block>
      <div className="waiting-dots">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}
