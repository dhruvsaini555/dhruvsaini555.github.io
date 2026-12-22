import React, { useContext, useEffect, useRef, useState } from 'react';
import Peer from 'peerjs';
import { OnlineHost, cleanName, MIN_PLAYERS, MAX_PLAYERS } from './onlineHost';
import { S } from './engine';
import { sfx } from './audio';
import { eventImg, statusImg, uiImg, logoImg, Block, Heading } from './ui';

const ROT = [-1.4, 1.1, -0.7, 1.5, -1.1, 0.8, -1.6, 0.6, -0.9, 1.2];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_PREFIX = 'trplagt-v1-';
const JOIN_TIMEOUT_MS = 25000;
const STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];
const PEERJS_TURN = {
  urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
  username: 'peerjs',
  credential: 'peerjsp',
};

function makeCode() {
  let s = '';
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}
const peerIdFor = (code) => ROOM_PREFIX + String(code).toLowerCase();

let iceServersPromise = null;

function turnCredentialsUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const key = params.get('turnkey') || import.meta.env.VITE_TURN_API_KEY || '';
    if (!key) return '';
    const app = import.meta.env.VITE_TURN_APP || 'triple-agent';
    return `https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`;
  } catch {
    return '';
  }
}

/* Static Metered TURN credentials from build env. They are visible in the
   browser, which is normal for TURN. */
function staticTurnServers() {
  try {
    const username = import.meta.env.VITE_TURN_USERNAME || '';
    const credential = import.meta.env.VITE_TURN_PASSWORD || '';
    if (!username || !credential) return [];
    const host = import.meta.env.VITE_TURN_HOST || 'standard.relay.metered.ca';
    return [{
      urls: [
        `turn:${host}:80`,
        `turn:${host}:80?transport=tcp`,
        `turn:${host}:443`,
        `turns:${host}:443?transport=tcp`,
      ],
      username,
      credential,
    }];
  } catch {
    return [];
  }
}

/* Load ICE servers once. With a TURN key or static TURN login, players on
   different networks can connect through the relay. Without TURN, only STUN
   and the shared PeerJS relay are used. */
function loadIceServers() {
  if (iceServersPromise) return iceServersPromise;
  iceServersPromise = (async () => {
    const staticTurn = staticTurnServers();
    const fallback = [...STUN_SERVERS, ...staticTurn, PEERJS_TURN];
    const url = turnCredentialsUrl();
    if (!url) return fallback;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          return [...STUN_SERVERS, ...data, ...staticTurn, PEERJS_TURN];
        }
      }
    } catch {
      /* use fallback */
    }
    return fallback;
  })();
  return iceServersPromise;
}

function peerOptions(iceServers) {
  let custom = null;
  try {
    const raw = new URLSearchParams(window.location.search).get('peerserver');
    if (raw) {
      const [host, port] = raw.split(':');
      if (host) custom = { host, port: Number(port) || 9000, path: '/', secure: false, debug: 0 };
    }
  } catch {
    /* ignore */
  }
  const config = { iceServers, sdpSemantics: 'unified-plan' };
  return custom ? { ...custom, config } : { debug: 0, config };
}

function peerErrorText(err) {
  switch (err?.type) {
    case 'peer-unavailable':
      return 'Room not found. Check the code and try again.';
    case 'unavailable-id':
      return 'That room code is already in use. Try again.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return 'Cannot reach the matchmaking server. Check your internet connection and try again.';
    case 'browser-incompatible':
      return 'This browser does not support online play.';
    default:
      return 'Connection problem. Check your internet connection and try again.';
  }
}

/* ------------------------------------------------------------------ */
/* Small shared pieces                                                 */
/* ------------------------------------------------------------------ */
function WaitingDots() {
  return (
    <span className="o-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

const VoiceContext = React.createContext(null);
const ExitContext = React.createContext(null);

function VoiceButton() {
  const voice = useContext(VoiceContext);
  const onLeave = useContext(ExitContext);
  if (!voice) return null;
  return (
    <>
      <button
        type="button"
        className={`o-voice-btn ${voice.on ? 'is-on' : ''}`}
        disabled={!!voice.busy}
        onClick={() => {
          sfx('tap', 0.3);
          voice.toggle();
        }}
      >
        {voice.on ? 'MUTE' : 'UNMUTE'}
      </button>
      {onLeave && (
        <button
          type="button"
          className="o-leave"
          onClick={() => {
            sfx('tap', 0.3);
            onLeave();
          }}
        >
          Leave room
        </button>
      )}
    </>
  );
}

function VoiceDock() {
  return (
    <div className="o-bottom o-bottom--voice">
      <div className="o-btn-row">
        <VoiceButton />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Landing                                                             */
/* ------------------------------------------------------------------ */
export function LandingScreen({ onLocal, onOnline }) {
  return (
    <div className="screen landing-screen">
      <div className="landing-hero">
        <div className="landing-logo">
          <Block className="title-word title-word--triple">Triple</Block>
          <Block className="title-word title-word--agent">Agent!</Block>
        </div>
        <img className="landing-men" src={uiImg('twoMen')} alt="" draggable="false" />
      </div>
      <div className="landing-cta">
        <div className="landing-menu">
          <button
            type="button"
            className="landing-btn landing-btn--online"
            onClick={() => {
              sfx('tap', 0.35);
              onOnline();
            }}
          >
            <span className="landing-btn-label">PLAY ONLINE</span>
            <span className="landing-btn-sub">Each player uses their own device</span>
          </button>
          <button
            type="button"
            className="landing-btn landing-btn--local"
            onClick={() => {
              sfx('tap', 0.35);
              onLocal();
            }}
          >
            <span className="landing-btn-label">PLAY LOCALLY</span>
            <span className="landing-btn-sub">Pass one device around the group</span>
          </button>
        </div>
        <div className="landing-note">5–9 agents · Online rooms are free and peer-to-peer</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Online home                                                         */
/* ------------------------------------------------------------------ */
function OnlineHome({ name, setName, code, setCode, onCreate, onJoin, onExit, busy, error }) {
  const [localCode, setLocalCode] = useState(code || '');
  return (
    <div className="screen o-screen o-home">
      <Heading>PLAY ONLINE</Heading>
      <div className="o-scroll o-home-scroll">
        <Block className="o-form-card">
          <label className="o-label" htmlFor="o-name">
            Your agent name
          </label>
          <input
            id="o-name"
            className="o-input"
            value={name}
            placeholder="Agent name"
            maxLength={18}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="words"
            spellCheck={false}
            onChange={(e) => setName(e.target.value)}
          />

          <button
            type="button"
            className="o-btn o-btn--wide"
            disabled={!!busy}
            onClick={() => onCreate(name)}
          >
            {busy === 'host' ? (
              <>
                CREATING ROOM
                <WaitingDots />
              </>
            ) : (
              'CREATE A ROOM'
            )}
          </button>
          <div className="o-form-hint">You become the host. Your device runs the game and keeps the room open.</div>

          <div className="o-or">
            <span>OR JOIN A ROOM</span>
          </div>

          <label className="o-label" htmlFor="o-code">
            Room code
          </label>
          <input
            id="o-code"
            className="o-input o-input--code"
            value={localCode}
            placeholder="ABCD"
            maxLength={4}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(e) => {
              const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
              setLocalCode(v);
              setCode(v);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onJoin(localCode, name);
            }}
          />
          <button
            type="button"
            className="o-btn o-btn--wide o-btn--alt"
            disabled={!!busy}
            onClick={() => onJoin(localCode, name)}
          >
            {busy === 'join' ? (
              <>
                JOINING ROOM
                <WaitingDots />
              </>
            ) : (
              'JOIN ROOM'
            )}
          </button>
        </Block>

        {error && (
          <div className="o-error" role="alert">
            <Block dark>{error}</Block>
          </div>
        )}

        <div className="o-home-note">
          Free to play. No account, no payment. Players connect directly to each other.
        </div>
      </div>
      <div className="o-home-bottom">
        <button type="button" className="o-leave" onClick={onExit}>
          Back to start
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Lobby                                                               */
/* ------------------------------------------------------------------ */
function LobbyOpSettings({ opSettings, isHost, act }) {
  if (!opSettings) return null;
  const { enabledCount, totalCount, presets, events } = opSettings;
  const selectedId = null;
  return (
    <Block className="o-roles-card o-ops-card">
      <div className="o-roles-head">
        <span className="o-roles-title">OPERATIONS</span>
        <span className="o-roles-badge">
          {enabledCount} of {totalCount}
        </span>
      </div>
      <div className="o-role-desc o-ops-desc">Choose which operations to keep. Guests see this list.</div>
      <div className="o-ops-presets">
        <span className="mini-banner">Presets</span>
        <div className="o-ops-preset-row">
          {presets.map((p) => {
            const ids = p.ids || [];
            const active = events.length === 0 || events.every((e) => !e.enabled === ids.includes(e.id));
            return (
              <button
                key={p.id}
                type="button"
                className={`preset-btn ${active ? 'is-selected' : ''}`}
                onClick={() => {
                  sfx('tick', 0.35);
                  act.applyEventPreset({ presetId: p.id });
                }}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </div>
      <div className="o-ops-grid">
        {events.map((e) => (
          <button
            key={e.id}
            type="button"
            className={`o-ops-entry ${e.enabled ? 'is-on' : 'is-off'}`}
            onClick={() => {
              sfx('tick', 0.3);
              act.toggleEvent({ eventId: e.id });
            }}
          >
            <span className="ops-check">{e.enabled ? '✓' : ''}</span>
            <span className="ops-thumb">
              <img src={eventImg(e.id)} alt="" draggable="false" />
            </span>
            <span className="ops-entry-name">
              {e.name}
              {e.hidden && <i className="tag-hidden">HIDDEN</i>}
            </span>
          </button>
        ))}
      </div>
      {isHost ? (
        <div className="o-role-hint">Tap any operation to keep or exclude it.</div>
      ) : null}
    </Block>
  );
}

function LobbyRoleSettings({ roleSettings, isHost, act }) {
  const [selectedId, setSelectedId] = useState(null);
  if (!roleSettings) return null;
  const modeLabels = ['Off', 'Balanced', 'Custom'];
  const modeDescriptions = [S.RoleSelectionOff, S.RoleSelectionBalanced, S.RoleSelectionCustom];
  const mode = roleSettings.mode;
  const roles = roleSettings.roles || [];
  const selectedRole = roles.find((r) => r.id === selectedId) || null;
  const enabledCount = roles.filter((r) => r.enabled).length;

  return (
    <Block className="o-roles-card">
      <div className="o-roles-head">
        <span className="o-roles-title">ROLES</span>
        <div className="o-role-modes">
          {modeLabels.map((label, i) => (
            <button
              key={i}
              type="button"
              className={`o-role-mode-btn ${mode === i ? 'is-selected' : ''}`}
              onClick={() => {
                sfx('tick', 0.3);
                act.setRoleMode({ mode: i });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="o-role-desc">{modeDescriptions[mode]}</div>
      <div className="o-roles-grid">
        {roles.map((r) => {
          const isSelected = selectedId === r.id;
          return (
            <button
              key={r.id}
              type="button"
              className={`o-role-item ${r.enabled ? 'is-on' : 'is-off'} ${isSelected ? 'is-selected' : ''}`}
              onClick={() => {
                sfx('tick', 0.3);
                setSelectedId((prev) => (prev === r.id ? null : r.id));
                if (isHost && mode === 2) {
                  act.toggleRole({ roleId: r.id });
                }
              }}
            >
              <img src={statusImg(r.id)} alt="" draggable="false" />
              <span className="o-role-item-text">
                <b>{r.name}</b>
                <small className={r.faction === 'Red' ? 'is-red' : 'is-blue'}>
                  {r.faction === 'Red' ? 'VIRUS' : 'Service'}
                </small>
              </span>
              <span className={`o-role-pill ${r.enabled ? 'is-on' : 'is-off'}`}>
                {r.enabled ? 'ON' : 'OFF'}
                {!r.enabled && r.banned ? ' (excluded)' : ''}
              </span>
            </button>
          );
        })}
      </div>

      {isHost && mode === 2 ? (
        <div className="o-role-hint">Tap any role to include or exclude it.</div>
      ) : null}

      {selectedRole ? (
        <div className="o-role-detail">
          <b>{selectedRole.name}:</b> {selectedRole.description}
        </div>
      ) : null}
    </Block>
  );
}

function LobbyView({ view, act, onCopy, copied }) {
  return (
    <div className="screen o-screen o-lobby">
      <Heading>ONLINE LOBBY</Heading>
      <div className="o-scroll o-lobby-scroll">
        <Block className="o-code-card">
          <div className="o-code-label">ROOM CODE</div>
          <div className="o-code-row">
            <div className="o-code">{view.code}</div>
            <button
              type="button"
              className="o-btn o-btn--small"
              onClick={() => {
                sfx('tap', 0.3);
                onCopy();
              }}
            >
              {copied ? 'COPIED' : 'COPY'}
            </button>
          </div>
          <div className="o-code-hint">Share this code with the other players. They choose Join a room.</div>
        </Block>

        <div className="o-lobby-count">
          {view.players.length} of {view.maxPlayers} agents in the room
        </div>

        <div className="o-player-list">
          {view.players.map((p) => (
            <div
              key={p.id}
              className={`o-player-row ${p.offline ? 'is-offline' : ''}`}
            >
              <div className="o-player-card">
                <span className="o-player-name">{p.name}</span>
                <span className="o-player-tags">
                  {p.offline ? (
                    <span className="o-tag o-tag--off">OFFLINE</span>
                  ) : null}
                </span>
              </div>
            </div>
          ))}
        </div>

        <Block className="o-roles-card o-ops-card">
          <div className="o-roles-head">
            <span className="o-roles-title">OPERATIONS</span>
            <span className="o-roles-badge">
              {view.opSettings?.enabledCount} of {view.opSettings?.totalCount}
            </span>
          </div>
          <div className="o-role-desc o-ops-desc">Choose which operations to keep. Guests see this list.</div>
          <div className="o-ops-presets">
            <span className="mini-banner">Presets</span>
            <div className="o-ops-preset-row">
              {view.opSettings?.presets.map((p) => {
                const ids = p.ids || [];
                const active = view.opSettings?.events.length === 0 || view.opSettings?.events.every((e) => !e.enabled === ids.includes(e.id));
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`preset-btn ${active ? 'is-selected' : ''}`}
                    onClick={() => {
                      sfx('tick', 0.35);
                      act.applyEventPreset({ presetId: p.id });
                    }}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="o-ops-grid">
            {view.opSettings?.events.map((e) => (
              <button
                key={e.id}
                type="button"
                className={`o-ops-entry ${e.enabled ? 'is-on' : 'is-off'}`}
                onClick={() => {
                  sfx('tick', 0.3);
                  act.toggleEvent({ eventId: e.id });
                }}
              >
                <span className="ops-check">{e.enabled ? '✓' : ''}</span>
                <span className="ops-thumb">
                  <img src={eventImg(e.id)} alt="" draggable="false" />
                </span>
                <span className="ops-entry-name">
                  {e.name}
                  {e.hidden && <i className="tag-hidden">HIDDEN</i>}
                </span>
              </button>
            ))}
          </div>
          {view.you.isHost ? (
            <div className="o-role-hint">Tap any operation to keep or exclude it.</div>
          ) : null}
        </Block>

        <Block className="o-roles-card">
          <div className="o-roles-head">
            <span className="o-roles-title">ROLES</span>
            <div className="o-role-modes">
              {['Off', 'Balanced', 'Custom'].map((label, i) => (
                <button
                  key={i}
                  type="button"
                  className={`o-role-mode-btn ${view.roleSettings?.mode === i ? 'is-selected' : ''}`}
                  onClick={() => {
                    sfx('tick', 0.3);
                    act.setRoleMode({ mode: i });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="o-role-desc">{view.roleSettings?.mode === 0 ? S.RoleSelectionOff : view.roleSettings?.mode === 1 ? S.RoleSelectionBalanced : S.RoleSelectionCustom}</div>
          <div className="o-roles-grid">
            {view.roleSettings?.roles.map((r) => {
              const isSelected = false;
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`o-role-item ${r.enabled ? 'is-on' : 'is-off'} ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => {
                    sfx('tick', 0.3);
                    if (view.you.isHost && view.roleSettings?.mode === 2) {
                      act.toggleRole({ roleId: r.id });
                    }
                  }}
                >
                  <img src={statusImg(r.id)} alt="" draggable="false" />
                  <span className="o-role-item-text">
                    <b>{r.name}</b>
                    <small className={r.faction === 'Red' ? 'is-red' : 'is-blue'}>
                      {r.faction === 'Red' ? 'VIRUS' : 'Service'}
                    </small>
                  </span>
                  <span className={`o-role-pill ${r.enabled ? 'is-on' : 'is-off'}`}>
                    {r.enabled ? 'ON' : 'OFF'}
                    {!r.enabled && r.banned ? ' (excluded)' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {view.you.isHost && view.roleSettings?.mode === 2 ? (
            <div className="o-role-hint">Tap any role to include or exclude it.</div>
          ) : null}
        </Block>

        <div className="o-lobby-hint">{view.startHint}</div>
      </div>

      <div className="o-bottom">
        <div className="o-btn-row">
          {view.you.isHost ? (
            <button
              type="button"
              className="o-btn"
              disabled={!view.canStart}
              onClick={() => {
                sfx('tap', 0.35);
                act.start();
              }}
            >
              START GAME
            </button>
          ) : (
            <div className="o-waiting-inline">
              WAITING FOR THE HOST
              <WaitingDots />
            </div>
          )}
                    <VoiceButton />
        </div>
      </div>
    </div>
  );
}






function TopBar({ view }) {
  const voice = useContext(VoiceContext);
  const speakers = (voice && voice.speakers) || [];
  return (
    <div className="o-topbar">
      <span className="o-chip">ROOM {view.code}</span>
      {speakers.length > 0 && (
        <span className="o-speaking" role="status" aria-live="polite">
          <i className="o-speaking-dot" />
          {speakers.join(', ')} {speakers.length > 1 ? 'are talking' : 'is talking'}
        </span>
      )}
      <span className="o-chip o-chip--you">
        {view.you.name}
        {view.you.isHost ? ' · HOST' : ''}
      </span>
    </div>
  );
}

function ReadyBar({ view, act, label = 'READY', variant = '' }) {
  const conn = view.players.filter((p) => !p.offline);
  const readyCount = conn.filter((p) => (view.readyNames || []).includes(p.name)).length;
  return (
    <div className={`o-bottom ${variant ? `o-bottom--${variant}` : ''}`}>
      <div className="o-ready-count">
        {readyCount} of {conn.length} ready
      </div>
      <div className="o-btn-row">
        {view.youReady ? (
          <div className="o-waiting-inline">
            WAITING FOR OTHERS
            <WaitingDots />
          </div>
        ) : (
          <button
            type="button"
            className="o-btn"
            onClick={() => {
              sfx('tap', 0.3);
              act.ready();
            }}
          >
            {label}
          </button>
        )}
        <VoiceButton />
      </div>
    </div>
  );
}

function WaitingCard({ title, sub, icon, img }) {
  return (
    <div className="o-scroll o-center">
      {img ? (
        <img className="o-wait-img" src={img} alt="" draggable="false" />
      ) : (
        <img className="o-wait-img o-wait-img--ui" src={uiImg(icon || 'twoMen')} alt="" draggable="false" />
      )}
      <div className="o-wait-title">{title}</div>
      {sub && <div className="o-wait-sub">{sub}</div>}
      <WaitingDots />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Briefing / role                                                     */
/* ------------------------------------------------------------------ */
function BriefingView({ view, act }) {
  return (
    <div className="screen o-screen o-briefing">
      <Heading>{S.StartInfoTitle}</Heading>
      <div className="o-scroll">
        <Block className="briefing-text o-brief-text">{view.text}</Block>
        <div className="briefing-teams">
          <Block className="team-card team-card--blue">
            <img src={uiImg('blueTeam')} alt="" draggable="false" />
            <div className="team-card-label">
              <span>The Service</span>
              <small>{view.blueCount} agents</small>
            </div>
          </Block>
          <Block className="team-card team-card--red">
            <img src={uiImg('redTeam')} alt="" draggable="false" />
            <div className="team-card-label">
              <span>VIRUS</span>
              <small>{view.redCount} double agents</small>
            </div>
          </Block>
        </div>
      </div>
      <ReadyBar view={view} act={act} label="READY" />
    </div>
  );
}

function RoleView({ view, act }) {
  const r = view.role;
  if (!r) {
    return (
      <div className="screen o-screen o-role">
        <Heading>YOUR ROLE</Heading>
        <WaitingCard title="Waiting for the others" sub="Your role is not ready yet." icon="passport" />
        <VoiceDock />
      </div>
    );
  }
  return (
    <div className="screen o-screen o-role">
      <div className="o-scroll o-role-scroll">
        {r.isBlue ? (
          <>
            <img className="role-emblem" src={uiImg('blueTeam')} alt="" draggable="false" />
            <Block className="agency-heading">
              <span>{S.YouAreOnTheBlueTeam}</span>
              <img src={logoImg('blue-logo')} alt="" draggable="false" />
            </Block>
            {r.special && (
              <Block className="role-text">
                <b>{r.roleName}:</b>
                <br />
                {r.special}
              </Block>
            )}
            <Block className="mission-card">{r.instructions}</Block>
            <Block className="mission-card mission-card--small">
              {String(S.MissionTextBlue2).replace('$NUMOFRED$', r.redCount)}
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
            {r.special && (
              <Block className="role-text">
                <b>{r.roleName}:</b>
                <br />
                {r.special}
              </Block>
            )}
            <Block className="mission-card">{r.instructions}</Block>
          </>
        )}
        <Block className="others-card">
          <div className="others-text">
            {r.othersText}
            {r.extras && (
              <>
                <br />
                {r.extras}
              </>
            )}
          </div>
          {r.others.length > 0 && (
            <div className="others-names">
              {r.others.map((name, i) => (
                <div
                  className="other-name"
                  key={name}
                  style={{ ['--rot']: `${ROT[(i + 2) % ROT.length]}deg` }}
                >
                  <span className="other-name-shadow" />
                  <span className="other-name-card">{name}</span>
                </div>
              ))}
            </div>
          )}
        </Block>
      </div>
      <ReadyBar view={view} act={act} label="I KNOW MY ROLE" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Operations                                                          */
/* ------------------------------------------------------------------ */
function OpIntroView({ view, act }) {
  const intro = view.intro;
  if (!intro) return null;
  return (
    <div className="screen o-screen o-opintro">
      <Heading>{intro.title}</Heading>
      <div className="o-scroll">
        <div className="o-op-label">
          OPERATION {view.opNumber} OF {view.totalOps} · {view.activeName.toUpperCase()}
        </div>
        <img
          className="o-event-img"
          src={eventImg(intro.iconId)}
          alt=""
          draggable="false"
        />
        <Block className="o-visibility">{intro.visibilityText}</Block>
        <Block className="o-card o-desc">{intro.desc}</Block>
        <div className="o-note">
          {view.youAreActive
            ? 'Read this out loud. Then continue in secret on your own device.'
            : `${view.activeName} reads this out loud. Get ready to continue.`}
        </div>
      </div>
      <ReadyBar view={view} act={act} label="READY" />
    </div>
  );
}

function ActiveEvent({ ev, act }) {
  const [picked, setPicked] = useState([]);
  const [sel, setSel] = useState(ev.mode === 'choice' ? ev.selected : null);

  if (ev.mode === 'pick') {
    const ok = picked.length >= ev.min && picked.length <= ev.max;
    const toggle = (i) => {
      sfx('tick', 0.3);
      setPicked((prev) => {
        if (prev.includes(i)) return prev.filter((x) => x !== i);
        if (prev.length >= ev.max) return [...prev.slice(1), i];
        return [...prev, i];
      });
    };
    return (
      <div className="screen o-screen o-event">
        <Heading>
          OPERATION {ev.opNumber} OF {ev.totalOps}
        </Heading>
        <div className="o-scroll">
          <Block className="o-card o-ev-instructions">{ev.instructions}</Block>
          <div className={`o-pick-grid ${ev.list.length >= 7 ? 'o-pick-grid--dense' : ''}`}>
            {ev.list.map((name, i) => (
              <button
                key={name}
                type="button"
                className={`o-pick ${picked.includes(i) ? 'is-selected' : ''}`}
                style={{ ['--rot']: `${ROT[i % ROT.length]}deg` }}
                onClick={() => toggle(i)}
              >
                <span className="o-pick-shadow" />
                <span className="o-pick-card">{name}</span>
              </button>
            ))}
          </div>
          <div className="o-note">
            Pick {ev.min === ev.max ? ev.min : `${ev.min} to ${ev.max}`} · {picked.length} selected
          </div>
        </div>
        <div className="o-bottom">
          <div className="o-ready-count">{ev.progress}</div>
          <div className="o-btn-row">
            <button
              type="button"
              className="o-btn"
              disabled={!ok}
              onClick={() => {
                sfx('tap', 0.3);
                act.submitEvent({ picked });
              }}
            >
              CONFIRM
            </button>
            <VoiceButton />
          </div>
        </div>
      </div>
    );
  }

  let body;
  let heading = (
    <>
      OPERATION {ev.opNumber} OF {ev.totalOps}
    </>
  );
  let bottomHint = ev.progress || '';
  let payload = {};
  let confirmDisabled = false;
  let confirmLabel = 'CONFIRM';

  switch (ev.mode) {
    case 'choice': {
      const hidden = !!ev.buttonsHidden;
      confirmDisabled = !hidden && !sel;
      payload = { selected: hidden ? null : sel };
      body = (
        <>
          <Block className="o-card o-ev-instructions">{ev.instructions}</Block>
          {ev.faction && (
            <img
              className="o-emblem"
              style={{
                width: hidden ? 470 : 340,
                height: hidden ? 470 : 340,
              }}
              src={uiImg(ev.faction === 'Blue' ? 'blueTeam' : 'redTeam')}
              alt=""
              draggable="false"
            />
          )}
          {!hidden && (
            <div className="o-choices">
              {ev.order.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`o-choice ${sel === key ? 'is-selected' : ''}`}
                  onClick={() => {
                    sfx('tick', 0.35);
                    setSel(key);
                  }}
                >
                  <span className="o-choice-shadow" />
                  <span className="o-choice-card">{ev.labels[key]}</span>
                </button>
              ))}
            </div>
          )}
        </>
      );
      break;
    }
    case 'share':
      body = (
        <>
          <div className="o-share-name">{ev.nameUpper}</div>
          <div className="o-works-label">works for:</div>
          <img
            className="o-emblem"
            style={{ width: 440, height: 440 }}
            src={uiImg(ev.faction === 'Blue' ? 'blueTeam' : 'redTeam')}
            alt=""
            draggable="false"
          />
          <Block className="o-card o-ev-instructions">{ev.instructions}</Block>
          <div className="o-note">Only show this screen to the chosen player.</div>
        </>
      );
      break;
    case 'emblem':
      body = (
        <>
          <Block className="o-card o-ev-instructions">{ev.instructions}</Block>
          <img
            className="o-emblem"
            style={{ width: Math.min(ev.emblemSize || 480, 460), height: Math.min(ev.emblemSize || 480, 460) }}
            src={uiImg(ev.faction === 'Blue' ? 'blueTeam' : 'redTeam')}
            alt=""
            draggable="false"
          />
          {ev.tip && <Block className="o-card o-tip">{ev.tip}</Block>}
          <div className="o-note">For your eyes only.</div>
        </>
      );
      break;
    case 'target':
      heading = ev.title;
      body = (
        <>
          <Block className="o-card o-ev-instructions">{ev.instructions}</Block>
          <Block className="o-target-card">
            <div className="o-target-label">{ev.targetInstruction}</div>
            <div className="o-target-name">{ev.targetText}</div>
          </Block>
          {ev.tip && <Block className="o-card o-tip">{ev.tip}</Block>}
          <div className="o-note">For your eyes only.</div>
        </>
      );
      break;
    case 'pair':
      body = (
        <>
          <Block className="o-card o-ev-instructions">{ev.instructions}</Block>
          <div className="o-pair-label">{ev.targetInstructions}</div>
          <Block className="o-pair-card">
            <div className="o-pair-names">{ev.targets}</div>
          </Block>
          <div className="o-note">For your eyes only.</div>
        </>
      );
      break;
    default:
      body = (
        <>
          <Block className="o-card o-ev-instructions">{ev.instructions}</Block>
          <div className="o-note">For your eyes only.</div>
        </>
      );
  }

  return (
    <div className="screen o-screen o-event">
      <Heading>{heading}</Heading>
      <div className="o-scroll o-center">{body}</div>
      <div className="o-bottom">
        <div className="o-ready-count">{bottomHint}</div>
        <div className="o-btn-row">
          <button
            type="button"
            className="o-btn"
            disabled={confirmDisabled}
            onClick={() => {
              sfx('tap', 0.3);
              act.submitEvent(payload);
            }}
          >
            {confirmLabel}
          </button>
          <VoiceButton />
        </div>
      </div>
    </div>
  );
}

function OpEventView({ view, act }) {
  if (!view.event) {
    return (
      <div className="screen o-screen o-event">
        <Heading>
          OPERATION {view.opNumber} OF {view.totalOps}
        </Heading>
        <WaitingCard
          title={`${view.activeName} is carrying out an operation`}
          sub="Wait for them to finish on their device."
          icon="twoMen"
        />
        <VoiceDock />
      </div>
    );
  }
  return <ActiveEvent ev={view.event} act={act} />;
}

function OpResultView({ view, act }) {
  const r = view.result;
  if (!r) {
    return (
      <div className="screen o-screen o-result-op">
        <Heading>
          OPERATION {view.opNumber} OF {view.totalOps}
        </Heading>
        <WaitingCard
          title={view.share ? 'Waiting for the chosen player' : `${view.activeName} is reading the result`}
          sub={view.share ? 'Their screen shows the confession.' : 'Wait for them to finish on their device.'}
          icon="twoMen"
        />
        <VoiceDock />
      </div>
    );
  }
  if (r.layout === 'infoForTwo') {
    return (
      <div className="screen o-screen o-result-op">
        <Heading>{r.title}</Heading>
        <div className="o-scroll o-center">
          <Block className="o-card o-ev-instructions">{r.text}</Block>
          <div className="o-big-target">{r.bigTarget}</div>
          <div className="o-works-label">{r.worksFor}</div>
          <img
            className="o-emblem"
            style={{ width: 400, height: 400 }}
            src={uiImg(r.faction === 'Red' ? 'redTeam' : 'blueTeam')}
            alt=""
            draggable="false"
          />
          <div className="o-note">Both of you can see this result.</div>
        </div>
        <div className="o-bottom">
          <div className="o-ready-count">{r.progress}</div>
          <div className="o-btn-row">
            <button
              type="button"
              className="o-btn"
              onClick={() => {
                sfx('tap', 0.3);
                act.continueResult();
              }}
            >
              CONTINUE
            </button>
            <VoiceButton />
          </div>
        </div>
      </div>
    );
  }
  if (r.layout === 'shareResult') {
    return (
      <div className="screen o-screen o-result-op">
        <Heading>{r.title}</Heading>
        <div className="o-scroll o-center">
          <div className="o-share-name">{r.nameUpper}</div>
          <div className="o-works-label">{r.aboveLogo}</div>
          <img
            className="o-emblem"
            style={{ width: 440, height: 440 }}
            src={uiImg(r.faction === 'Blue' ? 'blueTeam' : 'redTeam')}
            alt=""
            draggable="false"
          />
          <Block className="o-card o-ev-instructions">{r.text}</Block>
        </div>
        <div className="o-bottom">
          <div className="o-ready-count">{r.progress}</div>
          <div className="o-btn-row">
            <button
              type="button"
              className="o-btn"
              onClick={() => {
                sfx('tap', 0.3);
                act.continueResult();
              }}
            >
              CONFIRM
            </button>
            <VoiceButton />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="screen o-screen o-result-op">
      <Heading>{r.title}</Heading>
      <div className="o-scroll o-center">
        <Block
          className={`o-card o-ev-instructions ${r.hideSprite ? 'o-glitch' : ''}`}
        >
          {r.text}
        </Block>
        {!r.hideSprite && (
          <img
            className="o-emblem"
            style={{ width: 440, height: 440 }}
            src={uiImg(r.faction === 'Red' ? 'redTeam' : 'blueTeam')}
            alt=""
            draggable="false"
          />
        )}
        <div className="o-note">For your eyes only.</div>
      </div>
      <div className="o-bottom">
        <div className="o-ready-count">{r.progress}</div>
        <div className="o-btn-row">
          <button
            type="button"
            className="o-btn"
            onClick={() => {
              sfx('tap', 0.3);
              act.continueResult();
            }}
          >
            CONTINUE
          </button>
          <VoiceButton />
        </div>
      </div>
    </div>
  );
}

function DiscussionView({ view, act }) {
  return (
    <div className="screen o-screen o-discussion">
      <Heading>DISCUSSION PHASE</Heading>
      <div className="o-scroll">
        <Block className="o-card o-pre">{view.infoText}</Block>
        <Block className="o-card o-history-card">
          <div className="o-history-title">OPERATIONS</div>
          {view.history.map((h) => (
            <div className="o-history-row" key={h.name}>
              <img src={eventImg(h.iconId)} alt="" draggable="false" />
              <span className="o-history-names">
                <b>- {h.name}</b>
                <em>{h.label}</em>
              </span>
            </div>
          ))}
        </Block>
      </div>
      <ReadyBar view={view} act={act} label="READY TO VOTE" />
    </div>
  );
}

function VoteTurnView({ view, act }) {
  const [pick, setPick] = useState(null);
  if (!view.youVote) {
    return (
      <div className="screen o-screen o-vote">
        <Heading>ACCUSATION TIME</Heading>
        <WaitingCard
          title={`${view.activeName} is choosing whom to accuse`}
          sub={`Vote ${view.voteNumber} of ${view.voteTotal}`}
          img={uiImg('Accusation')}
        />
        <VoiceDock />
      </div>
    );
  }
  return (
    <div className="screen o-screen o-vote">
      <Heading>ACCUSATION TIME</Heading>
      <div className="o-scroll">
        {view.defector ? (
          <>
            <Block className="o-card o-ev-instructions">{view.defectorText}</Block>
            <img className="o-defector-img" src={eventImg('Defect')} alt="" draggable="false" />
          </>
        ) : (
          <>
            <Block className="o-card o-ev-instructions">{view.voteText}</Block>
            <div className={`o-pick-grid o-pick-grid--single ${view.list.length >= 7 ? 'o-pick-grid--dense' : ''}`}>
              {view.list.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  className={`o-pick ${pick === i ? 'is-selected' : ''}`}
                  style={{ ['--rot']: `${ROT[i % ROT.length]}deg` }}
                  onClick={() => {
                    sfx('tick', 0.35);
                    setPick(i);
                  }}
                >
                  <span className="o-pick-shadow" />
                  <span className="o-pick-card">{name}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="o-note">
          Vote {view.voteNumber} of {view.voteTotal} · Secret ballot
        </div>
      </div>
      <div className="o-bottom">
        <div className="o-ready-count">
          {view.defector ? 'You cannot vote.' : 'Choose one agent.'}
        </div>
        <div className="o-btn-row">
          <button
            type="button"
            className="o-btn"
            disabled={!view.defector && pick == null}
            onClick={() => {
              sfx('tap', 0.3);
              act.vote(view.defector ? {} : { pick });
            }}
          >
            {view.defector ? 'PASS' : 'CONFIRM VOTE'}
          </button>
          <VoiceButton />
        </div>
      </div>
    </div>
  );
}

function VoteRevealView({ view, act }) {
  const ranking = view.reveal?.ranking || [];
  const totalBallots = view.reveal?.totalBallots || 0;
  const topCount = ranking.length > 0 ? ranking.filter((r) => r.score === ranking[0].score).length : 0;
  return (
    <div className="screen o-screen o-votereveal">
      <Heading>VOTES REVEALED</Heading>
      <div className="o-scroll o-center">
        {ranking.length > 0 ? (
          <>
            <div className="o-rank-list">
              {ranking.map((r, i) => (
                <div
                  key={r.name}
                  className={`o-rank-row ${i === 0 ? 'is-top' : ''}`}
                  style={{
                    ['--rot']: `${ROT[i % ROT.length]}deg`,
                    animationDelay: `${i * 90}ms`,
                  }}
                >
                  <span className="o-rank-shadow" />
                  <span className="o-rank-card">
                    <span className="o-rank-name">{r.name}</span>
                    <span className="o-rank-score">{r.score}</span>
                  </span>
                </div>
              ))}
            </div>
            <div className="o-note">
              {topCount > 1
                ? 'Several agents tied for the most votes. Nobody is imprisoned.'
                : 'The agent with the most votes is imprisoned.'}
            </div>
          </>
        ) : (
          <div className="o-note">
            {totalBallots > 0
              ? 'Several agents tied for the most votes. Nobody is imprisoned.'
              : 'Nobody voted, so nobody is imprisoned.'}
          </div>
        )}
      </div>
      <ReadyBar view={view} act={act} label="SEE RESULT" />
    </div>
  );
}

function PlayerResultView({ view, act }) {
  const r = view.result;
  if (!r) return null;
  const others = r.others || [];
  const banners = r.banners || [];
  return (
    <div className="screen player-result-screen o-presult">
      <div className="o-pr-body">
      <div className="pr-title">
        <Block className="pr-name">{r.title}</Block>
        <Block dark className="pr-sub">
          {S.ImprisonedBanner}
        </Block>
      </div>

      {banners.length > 0 && (
        <div className={`pr-banners ${banners.length > 3 ? 'pr-banners--many' : ''}`}>
          {banners.map((b, i) => (
            <Block
              key={i}
              className={`pr-banner ${b.kind === 'status' ? 'pr-banner--status' : 'pr-banner--inbetween'}`}
              style={{ ['--rot']: `${ROT[i % ROT.length]}deg` }}
            >
              {b.text}
            </Block>
          ))}
        </div>
      )}

      <div className="pr-logo is-shrunk">
        {r.killed ? (
          <img
            key={r.isRed ? 'red' : 'blue'}
            className="pr-logo-img"
            src={uiImg(r.isRed ? 'redTeam' : 'blueTeam')}
            alt=""
            draggable="false"
          />
        ) : (
          <img className="pr-logo-img pr-logo-img--both" src={logoImg('logosTogether')} alt="" draggable="false" />
        )}
        {r.killed && <img className="pr-bars" src={uiImg('imprisoned')} alt="" draggable="false" />}
      </div>

      <div className="pr-winner-wrap">
        <Block
          dark={r.winnerKey === 'RedWins'}
          className={`pr-winner ${r.winnerKey === 'BlueWins' ? 'pr-winner--blue' : ''}`}
        >
          {S[r.winnerKey] || ''}
        </Block>
      </div>

      {others.length > 0 && (
        <div className={`pr-others ${others.length > 3 ? 'pr-others--many' : ''}`}>
          {others.map((o, i) => (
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
      </div>

      <ReadyBar view={view} act={act} label="CONTINUE" variant="result" />
    </div>
  );
}

function EndRowOnline({ row, delay }) {
  return (
    <div
      className={`end-row ${row.isBlue ? 'end-row--blue' : 'end-row--red'}`}
      style={{
        animationDelay: `${delay}ms`,
        ['--rot']: `${ROT[row.name.length % ROT.length] * 0.5}deg`,
      }}
    >
      <span className="end-row-shadow" />
      <span className="end-row-card">
        <img
          className="end-row-logo"
          src={logoImg(row.isBlue ? 'blue-logo' : 'red-logo')}
          alt=""
          draggable="false"
        />
        <span className="end-row-name">{row.name}</span>
        <span className="end-row-status">
          {row.statuses.map((tag, i) => (
            <span key={`${tag}-${i}`} className="end-status-btn o-status-static" title={tag}>
              <img src={statusImg(tag)} alt="" draggable="false" />
            </span>
          ))}
        </span>
      </span>
    </div>
  );
}

function EndView({ view, act }) {
  let order = 0;
  const nextDelay = () => 260 + (order++) * 110;
  return (
    <div className="screen end-screen o-end">
      <TopBar view={view} />
      <div className="end-scroll">
        <div className="end-spacer" style={{ animationDelay: `${nextDelay()}ms` }}>
          <Block dark>WINNERS</Block>
        </div>
        {view.winners.map((p) => (
          <EndRowOnline key={p.name} row={p} delay={nextDelay()} />
        ))}
        <div className="end-spacer end-spacer--losers" style={{ animationDelay: `${nextDelay()}ms` }}>
          <Block dark>LOSERS</Block>
        </div>
        {view.losers.map((p) => (
          <EndRowOnline key={p.name} row={p} delay={nextDelay()} />
        ))}
        <div className="end-bottom-space" />
      </div>
      <div className="o-bottom o-bottom--end">
        <div className="o-btn-row">
          {view.you.isHost ? (
            <button
              type="button"
              className="o-btn"
              onClick={() => {
                sfx('tap', 0.35);
                act.playAgain();
              }}
            >
              PLAY AGAIN
            </button>
          ) : (
            <div className="o-waiting-inline">
              WAITING FOR THE HOST
              <WaitingDots />
            </div>
          )}
          <VoiceButton />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Screen body                                                         */
/* ------------------------------------------------------------------ */
function ScreenBody({ view, act, voice }) {
  if (!view) {
    return (
      <div className="screen o-screen">
        <WaitingCard
          title="Connecting to the room…"
          sub="This can take a few seconds."
          icon="twoMen"
        />
      </div>
    );
  }
  let body;
  switch (view.phase) {
    case 'lobby':
      body = <LobbyView view={view} act={act} onCopy={act.copyCode} copied={act.copied} />;
      break;
    case 'briefing':
      body = <BriefingView view={view} act={act} />;
      break;
    case 'role':
      body = <RoleView view={view} act={act} />;
      break;
    case 'opIntro':
      body = <OpIntroView view={view} act={act} />;
      break;
    case 'opEvent':
      body = <OpEventView view={view} act={act} />;
      break;
    case 'opResult':
      body = <OpResultView view={view} act={act} />;
      break;
    case 'discussion':
      body = <DiscussionView view={view} act={act} />;
      break;
    case 'voteTurn':
      body = <VoteTurnView view={view} act={act} />;
      break;
    case 'voteReveal':
      body = <VoteRevealView view={view} act={act} />;
      break;
    case 'playerResult':
      body = <PlayerResultView view={view} act={act} />;
      break;
    case 'end':
      body = <EndView view={view} act={act} />;
      break;
    default:
      body = null;
  }
  const withTop = view.phase !== 'end';
  return (
    <VoiceContext.Provider value={voice}>
      <ExitContext.Provider value={act.exit}>
        <div className="o-room" data-online-phase={view.phase}>
          {withTop && <TopBar view={view} />}
          {voice && voice.error ? (
            <div className="o-voice-error" role="alert">
              {voice.error}
            </div>
          ) : null}
          <div key={view.phase} className="o-phase">
            {body}
          </div>
        </div>
      </ExitContext.Provider>
    </VoiceContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* OnlineApp: owns the PeerJS connection                               */
/* ------------------------------------------------------------------ */
export function OnlineApp({ onExit }) {
  const [screen, setScreen] = useState('home'); // 'home' | 'room'
  const [busy, setBusy] = useState(null); // 'host' | 'join' | null
  const [error, setError] = useState('');
  const [view, setView] = useState(null);
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [voiceOn, setVoiceOn] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [speakers, setSpeakers] = useState([]);

  const peerRef = useRef(null);
  const hostRef = useRef(null);
  const connsRef = useRef(new Map());
  const connRef = useRef(null);
  const isHostRef = useRef(false);
  const guestSeqRef = useRef(0);
  const joinSeqRef = useRef(0);
  const screenRef = useRef('home');
  const joinTimerRef = useRef(null);
  const aliveRef = useRef(true);
  const copyTimerRef = useRef(null);
  const pingTimerRef = useRef(null);
  const watchTimerRef = useRef(null);
  const lastHostMsgRef = useRef(0);
  const localStreamRef = useRef(null);
  const callsRef = useRef(new Map());
  const audioElsRef = useRef(new Map());
  const rosterRef = useRef([]);
  const voiceOnRef = useRef(false);
  const audioCtxRef = useRef(null);
  const analysersRef = useRef(new Map());
  const speakingUntilRef = useRef(new Map());
  const selfNameRef = useRef('');
  const peerNamesRef = useRef(new Map());

  const ensureAudioContext = () => {
    try {
      if (!audioCtxRef.current) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtxRef.current = new AC();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  };

  const setupAnalyser = (key, stream) => {
    if (!stream || analysersRef.current.has(key)) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);
      analysersRef.current.set(key, {
        analyser,
        data: new Uint8Array(analyser.frequencyBinCount),
      });
    } catch {
      /* ignore */
    }
  };

  const removeAnalyser = (key) => {
    analysersRef.current.delete(key);
    speakingUntilRef.current.delete(key);
  };

  const removeRemoteAudio = (peerId) => {
    const el = audioElsRef.current.get(peerId);
    if (el) {
      try {
        el.srcObject = null;
        el.remove();
      } catch {
        /* ignore */
      }
      audioElsRef.current.delete(peerId);
    }
  };

  const attachRemoteAudio = (peerId, stream) => {
    if (!stream) return;
    let el = audioElsRef.current.get(peerId);
    if (!el) {
      el = document.createElement('audio');
      el.autoplay = true;
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.style.display = 'none';
      document.body.appendChild(el);
      audioElsRef.current.set(peerId, el);
    }
    if (el.srcObject !== stream) el.srcObject = stream;
    setupAnalyser(peerId, stream);
    const played = el.play();
    if (played && played.catch) played.catch(() => {});
  };

  const closeVoiceCall = (peerId) => {
    const call = callsRef.current.get(peerId);
    if (call) {
      callsRef.current.delete(peerId);
      try {
        call.close();
      } catch {
        /* ignore */
      }
    }
    removeAnalyser(peerId);
    removeRemoteAudio(peerId);
  };

  const closeAllVoice = () => {
    for (const pid of [...callsRef.current.keys()]) closeVoiceCall(pid);
    for (const pid of [...audioElsRef.current.keys()]) removeRemoteAudio(pid);
    analysersRef.current.clear();
    speakingUntilRef.current.clear();
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          /* ignore */
        }
      });
      localStreamRef.current = null;
    }
    voiceOnRef.current = false;
  };

  const registerVoiceCall = (peerId, call) => {
    callsRef.current.set(peerId, call);
    call.on('stream', (stream) => {
      if (aliveRef.current) attachRemoteAudio(peerId, stream);
    });
    call.on('close', () => {
      if (callsRef.current.get(peerId) === call) {
        callsRef.current.delete(peerId);
        removeAnalyser(peerId);
        removeRemoteAudio(peerId);
      }
    });
    call.on('error', () => {
      if (callsRef.current.get(peerId) === call) {
        callsRef.current.delete(peerId);
        removeAnalyser(peerId);
        removeRemoteAudio(peerId);
      }
    });
  };

  const startVoiceCall = (peerId) => {
    const peer = peerRef.current;
    const stream = localStreamRef.current;
    if (!peer || !stream || !peerId) return;
    if (peer.id && peerId === peer.id) return;
    closeVoiceCall(peerId);
    const call = peer.call(peerId, stream);
    if (call) registerVoiceCall(peerId, call);
  };

  const handleIncomingCall = (call) => {
    if (!aliveRef.current || !call || !call.peer) return;
    const peerId = call.peer;
    closeVoiceCall(peerId);
    registerVoiceCall(peerId, call);
    try {
      if (localStreamRef.current) call.answer(localStreamRef.current);
      else call.answer();
    } catch {
      /* ignore */
    }
  };

  const syncVoiceMembers = () => {
    const roster = (rosterRef.current || []).filter((p) => p && !p.offline && p.peerId);
    const active = new Set(roster.map((p) => p.peerId));
    for (const pid of [...callsRef.current.keys()]) {
      if (!active.has(pid)) closeVoiceCall(pid);
    }
    if (!localStreamRef.current) return;
    for (const p of roster) {
      if (peerRef.current && p.peerId === peerRef.current.id) continue;
      if (!callsRef.current.has(p.peerId)) startVoiceCall(p.peerId);
    }
  };

  const toggleVoice = async () => {
    if (voiceBusy) return;
    setVoiceError('');
    if (voiceOnRef.current) {
      voiceOnRef.current = false;
      setVoiceOn(false);
      const stream = localStreamRef.current;
      if (stream) stream.getAudioTracks().forEach((t) => { t.enabled = false; });
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError('This browser cannot use the microphone. Try a newer browser.');
      return;
    }
    setVoiceBusy(true);
    ensureAudioContext();
    try {
      const hadStream = !!localStreamRef.current;
      let stream = localStreamRef.current;
      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!aliveRef.current || !peerRef.current) {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              /* ignore */
            }
          });
          return;
        }
        localStreamRef.current = stream;
      }
      stream.getAudioTracks().forEach((t) => { t.enabled = true; });
      setupAnalyser('self', stream);
      voiceOnRef.current = true;
      setVoiceOn(true);
      if (!hadStream) {
        for (const pid of [...callsRef.current.keys()]) closeVoiceCall(pid);
      }
      syncVoiceMembers();
    } catch (err) {
      const errName = err && err.name;
      let msg = 'Microphone access was denied. Allow microphone access in your browser, then press UNMUTE again.';
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        msg = 'No microphone was found. Connect a microphone, then press UNMUTE again.';
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        msg = 'Your microphone is busy in another app. Close that app, then press UNMUTE again.';
      } else if (errName === 'SecurityError') {
        msg = 'Microphone access is blocked on this page. Allow microphone access, then press UNMUTE again.';
      }
      if (aliveRef.current) setVoiceError(msg);
    } finally {
      if (aliveRef.current) setVoiceBusy(false);
    }
  };

  const cleanupPeer = () => {
    joinSeqRef.current += 1;
    closeAllVoice();
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        /* ignore */
      }
      audioCtxRef.current = null;
    }
    if (joinTimerRef.current) {
      clearTimeout(joinTimerRef.current);
      joinTimerRef.current = null;
    }
    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (watchTimerRef.current) {
      clearInterval(watchTimerRef.current);
      watchTimerRef.current = null;
    }
    for (const c of connsRef.current.values()) {
      try {
        c.close();
      } catch {
        /* ignore */
      }
    }
    connsRef.current.clear();
    const c = connRef.current;
    connRef.current = null;
    if (c) {
      try {
        c.close();
      } catch {
        /* ignore */
      }
    }
    const p = peerRef.current;
    peerRef.current = null;
    hostRef.current = null;
    isHostRef.current = false;
    if (p) {
      try {
        p.destroy();
      } catch {
        /* ignore */
      }
    }
  };

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      cleanupPeer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const roster = (view && view.players) || [];
    rosterRef.current = roster;
    selfNameRef.current = (view && view.you && view.you.name) || '';
    const names = new Map();
    for (const p of roster) if (p && p.peerId) names.set(p.peerId, p.name);
    peerNamesRef.current = names;
    syncVoiceMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (screen !== 'room') {
      setSpeakers((prev) => (prev.length ? [] : prev));
      return undefined;
    }
    const timer = setInterval(() => {
      const now = Date.now();
      for (const [key, item] of analysersRef.current) {
        if (key === 'self' && !voiceOnRef.current) continue;
        const data = item.data;
        item.analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        if (rms > 0.025) speakingUntilRef.current.set(key, now + 900);
      }
      const active = [];
      for (const [key, until] of [...speakingUntilRef.current.entries()]) {
        if (until > now && (key !== 'self' || voiceOnRef.current)) {
          const name = key === 'self' ? selfNameRef.current : peerNamesRef.current.get(key) || '';
          if (name && !active.includes(name)) active.push(name);
        } else if (until <= now) {
          speakingUntilRef.current.delete(key);
        }
      }
      active.sort();
      setSpeakers((prev) => (prev.join('|') === active.join('|') ? prev : active));
    }, 100);
    return () => clearInterval(timer);
  }, [screen]);

  const broadcast = () => {
    const h = hostRef.current;
    if (!h || !aliveRef.current) return;
    setView(h.buildView('host'));
    for (const [pid, conn] of connsRef.current.entries()) {
      if (conn && conn.open) {
        try {
          conn.send({ t: 'view', view: h.buildView(pid) });
        } catch {
          /* ignore */
        }
      }
    }
  };

  const acceptConn = (conn) => {
    let pid = null;
    conn._lastSeen = Date.now();
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object' || !aliveRef.current) return;
      conn._lastSeen = Date.now();
      const h = hostRef.current;
      if (!h) return;
      if (msg.t === 'pong') return;
      if (msg.t === 'join') {
        if (pid) return;
        const guestId = `p${++guestSeqRef.current}`;
        const res = h.addPlayer(guestId, msg.name, conn.peer);
        if (!res.ok) {
          try {
            conn.send({ t: 'reject', error: res.error });
          } catch {
            /* ignore */
          }
          setTimeout(() => {
            try {
              conn.close();
            } catch {
              /* ignore */
            }
          }, 150);
          return;
        }
        pid = guestId;
        connsRef.current.set(pid, conn);
        try {
          conn.send({ t: 'view', view: h.buildView(pid) });
        } catch {
          /* ignore */
        }
      } else if (pid && msg.t === 'action') {
        h.handleAction(pid, msg.action, msg.data);
      }
    });
    conn.on('close', () => {
      if (!pid) return;
      connsRef.current.delete(pid);
      const h = hostRef.current;
      if (h && aliveRef.current) h.removePlayer(pid);
    });
    conn.on('error', () => {
      /* close handler cleans up */
    });
  };

  const tryHost = async (cleanNameValue) => {
    const seq = ++joinSeqRef.current;
    setBusy('host');
    setError('');
    const iceServers = await loadIceServers();
    if (!aliveRef.current || seq !== joinSeqRef.current) return;
    const roomCode = makeCode();
    let peer;
    try {
      peer = new Peer(peerIdFor(roomCode), peerOptions(iceServers));
    } catch {
      setBusy(null);
      setError(peerErrorText({}));
      return;
    }
    peerRef.current = peer;
    let opened = false;
    const clearJoinTimer = () => {
      if (joinTimerRef.current) {
        clearTimeout(joinTimerRef.current);
        joinTimerRef.current = null;
      }
    };
    peer.on('open', () => {
      if (!aliveRef.current || peerRef.current !== peer || hostRef.current) return;
      opened = true;
      clearJoinTimer();
      peer.on('connection', acceptConn);
      peer.on('call', handleIncomingCall);
      const h = new OnlineHost({ code: roomCode, name: cleanNameValue });
      h.addPlayer('host', cleanNameValue, peer.id || peerIdFor(roomCode));
      hostRef.current = h;
      h.onUpdate = broadcast;
      isHostRef.current = true;
      setScreen('room');
      setBusy(null);
      setError('');
      broadcast();
      lastHostMsgRef.current = Date.now();
      watchTimerRef.current = setInterval(() => {
        if (!aliveRef.current || !hostRef.current) {
          clearInterval(watchTimerRef.current);
          watchTimerRef.current = null;
          return;
        }
        broadcast();
        lastHostMsgRef.current = Date.now();
      }, 2200);
    });
    peer.on('error', (err) => {
      if (opened) return;
      clearJoinTimer();
      setBusy(null);
      setError(peerErrorText(err));
    });
    pingTimerRef.current = setInterval(() => {
      if (!aliveRef.current || !peerRef.current || !isHostRef.current) {
        clearInterval(pingTimerRef.current);
        pingTimerRef.current = null;
        return;
      }
      try {
        peerRef.current.send({ t: 'ping' });
      } catch {
        /* ignore */
      }
    }, 8000);
    joinTimerRef.current = setTimeout(() => {
      if (!opened && peerRef.current === peer) {
        cleanupPeer();
        setBusy(null);
        setError('Timed out while creating the room. Check your internet connection and try again.');
      }
    }, JOIN_TIMEOUT_MS);
  };

  const tryJoin = async (rawCode, cleanNameValue) => {
    const roomCode = (rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (roomCode.length < 4) {
      setError('Enter a 4-character room code.');
      return;
    }
    if (!cleanNameValue || !cleanNameValue.trim()) {
      setError('Enter your agent name.');
      return;
    }
    const seq = ++joinSeqRef.current;
    setBusy('join');
    setError('');
    const iceServers = await loadIceServers();
    if (!aliveRef.current || seq !== joinSeqRef.current) return;
    let peer;
    try {
      peer = new Peer(undefined, peerOptions(iceServers));
    } catch {
      setBusy(null);
      setError(peerErrorText({}));
      return;
    }
    peerRef.current = peer;
    const clearJoinTimer = () => {
      if (joinTimerRef.current) {
        clearTimeout(joinTimerRef.current);
        joinTimerRef.current = null;
      }
    };
    let opened = false;
    peer.on('open', () => {
      if (!aliveRef.current || peerRef.current !== peer) return;
      opened = true;
      peer.on('call', handleIncomingCall);
      const target = peerIdFor(roomCode);
      const conn = peer.connect(target, { reliable: true });
      if (!conn) {
        clearJoinTimer();
        setBusy(null);
        setError('Could not reach the room.');
        return;
      }
      connRef.current = conn;
      conn.on('open', () => {
        conn.send({ t: 'join', name: cleanNameValue.trim() });
      });
      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'reject') {
          clearJoinTimer();
          setBusy(null);
          setError(msg.error || 'The room did not accept you.');
          return;
        }
        if (msg.t === 'view') {
          clearJoinTimer();
          setScreen('room');
          setView(msg.view);
          setBusy(null);
          setError('');
        }
      });
      conn.on('close', () => {
        if (screenRef.current !== 'room') return;
        clearJoinTimer();
        setScreen('home');
        setView(null);
        setError('The room connection closed.');
      });
      conn.on('error', () => {
        clearJoinTimer();
        setBusy(null);
        if (screenRef.current !== 'room') {
          setError('Could not connect to the room. Check your internet connection and try again.');
          return;
        }
        setScreen('home');
        setView(null);
        setError('The room connection failed.');
      });
    });
    peer.on('error', (err) => {
      if (opened && screenRef.current === 'room') return;
      if (opened && err?.type !== 'peer-unavailable' && err?.type !== 'network') return;
      clearJoinTimer();
      setBusy(null);
      setError(peerErrorText(err));
    });
    joinTimerRef.current = setTimeout(() => {
      if (peerRef.current !== peer || screenRef.current === 'room') return;
      cleanupPeer();
      setBusy(null);
      setError('Timed out while joining the room. Check the code and your internet connection, then try again.');
    }, JOIN_TIMEOUT_MS);
  };

  const copyCode = () => {
    const text = code || '';
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'absolute';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore */
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  const handleAction = (pid, action, data) => {
    // Guest actions are handled by the host via onSubmitEvent, onContinueResult, etc.
    // This is a no-op here; the host processes them.
  };

  const exitRoom = () => {
    cleanupPeer();
    setVoiceOn(false);
    setVoiceBusy(false);
    setVoiceError('');
    setSpeakers([]);
    setScreen('home');
    setView(null);
    setError('');
    setBusy(null);
    onExit();
  };

  const onLocal = () => {
    cleanupPeer();
    onExit();
  };

  const onOnline = () => {
    cleanupPeer();
    setVoiceOn(false);
    setVoiceBusy(false);
    setVoiceError('');
    setSpeakers([]);
    setScreen('home');
    setView(null);
    setError('');
    setBusy(null);
    setCopied(false);
    setName('');
    setCode('');
  };

  const onJoin = (rawCode, cleanName) => {
    tryJoin(rawCode, cleanName);
  };

  const onCreate = (cleanName) => {
    tryHost(cleanName);
  };

  const sendAction = (action, data) => {
    if (isHostRef.current) return;
    const c = connRef.current;
    if (c && c.open) {
      try {
        c.send({ t: 'action', action, data });
      } catch {
        setError('Could not send. Check your connection.');
      }
    }
  };

  return (
    <div className="online-shell">
      {screen === 'home' ? (
        <OnlineHome
          name={name}
          setName={setName}
          code={code}
          setCode={setCode}
          onCreate={onCreate}
          onJoin={onJoin}
          onExit={onExit}
          busy={busy}
          error={error}
        />
      ) : (
        <ScreenBody
          view={view}
          voice={{ on: voiceOn, busy: voiceBusy, error: voiceError, speakers, toggle: toggleVoice }}
          act={{
            exit: exitRoom,
            copyCode,
            copied: copied,
            start: () => {
              const h = hostRef.current;
              if (h) { h.startGame(); broadcast(); }
              else sendAction('start');
            },
            ready: () => {
              const h = hostRef.current;
              if (h) { h.onReady('host'); broadcast(); }
              else sendAction('ready');
            },
            setRoleMode: (data) => {
              const h = hostRef.current;
              if (h) { h.setRoleSelection(data?.mode); broadcast(); }
              else sendAction('setRoleSelection', data);
            },
            toggleRole: (data) => {
              const h = hostRef.current;
              if (h) { h.toggleRole(data?.roleId); broadcast(); }
              else sendAction('toggleRole', data);
            },
            toggleEvent: (data) => {
              const h = hostRef.current;
              if (h) { h.toggleEvent(data?.eventId); broadcast(); }
              else sendAction('toggleEvent', data);
            },
            applyEventPreset: (data) => {
              const h = hostRef.current;
              if (h) { h.applyEventPreset(data?.presetId); broadcast(); }
              else sendAction('applyEventPreset', data);
            },
            submitEvent: (data) => {
              const h = hostRef.current;
              if (h) { h.onSubmitEvent('host', data); broadcast(); }
              else sendAction('submitEvent', data);
            },
            continueResult: () => {
              const h = hostRef.current;
              if (h) { h.onContinueResult('host'); broadcast(); }
              else sendAction('continueResult');
            },
            vote: (data) => {
              const h = hostRef.current;
              if (h) { h.onVote('host', data); broadcast(); }
              else sendAction('vote', data);
            },
            playAgain: () => {
              const h = hostRef.current;
              if (h) { h.playAgain(); broadcast(); }
              else sendAction('playAgain');
            },
          }}
        />
      )}
    </div>
  );
}
