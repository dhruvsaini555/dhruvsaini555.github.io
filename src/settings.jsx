import React, { useState } from 'react';
import { S } from './engine';
import { sfx } from './audio';
import { eventImg, statusImg, Block } from './ui';

const ROLE_MODES = ['Off', 'Balanced', 'Custom'];
const MODE_DESCS = [S.RoleSelectionOff, S.RoleSelectionBalanced, S.RoleSelectionCustom];
const FACTION_LABEL = { Blue: 'The Service', Red: 'VIRUS' };

// Shared "Game Settings" panel used by the online lobby (host) and by local play.
// `data` shape:
// {
//   roleMode: 0 | 1 | 2,
//   roles: [{ id, name, faction, special, banned }],
//   events: [{ id, name, hidden, banned }],
//   presets: [{ id, name, ids }],
//   enabledEvents, totalEvents
// }
export function GameSettingsPanel({
  data,
  playerCount = 5,
  minEvents = 5,
  editable = true,
  onRoleMode,
  onToggleRole,
  onSetAllRoles,
  onToggleEvent,
  onPreset,
  onClose,
}) {
  const [tab, setTab] = useState('roles');
  if (!data) return null;
  const roles = data.roles || [];
  const events = data.events || [];
  const presets = data.presets || [];
  const mode = data.roleMode || 0;
  const keptCount = roles.filter((r) => !r.banned).length;
  const enabledEvents = data.enabledEvents ?? events.filter((e) => !e.banned).length;
  const totalEvents = data.totalEvents ?? events.length;
  const needed = Math.max(minEvents, playerCount || 0);
  const notEnoughEvents = enabledEvents < needed;

  const modeSummary = `${ROLE_MODES[mode] || 'Off'}${mode === 2 ? ` (${keptCount} kept)` : ''}`;

  const presetActive = (p) => {
    const ids = p.ids || [];
    if (!events.length) return false;
    return events.every((e) => !e.banned === ids.includes(e.id));
  };

  return (
    <div className="gs-overlay" role="dialog" aria-modal="true" aria-label="Game settings">
      <div className="gs-backdrop" onClick={onClose} />
      <div className="gs-panel">
        <div className="gs-head">
          <Block className="gs-title">GAME SETTINGS</Block>
          <button type="button" className="gs-close" aria-label="Close settings" onClick={onClose}>
            <span />
            <span />
          </button>
        </div>

        <div className="gs-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'roles'}
            className={`gs-tab ${tab === 'roles' ? 'is-active' : ''}`}
            onClick={() => {
              sfx('page', 0.3);
              setTab('roles');
            }}
          >
            ROLES
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'operations'}
            className={`gs-tab ${tab === 'operations' ? 'is-active' : ''}`}
            onClick={() => {
              sfx('page', 0.3);
              setTab('operations');
            }}
          >
            OPERATIONS
          </button>
        </div>

        <div className="gs-body">
          {tab === 'roles' ? (
            <>
              <div className="gs-mode-row">
                {ROLE_MODES.map((label, i) => (
                  <button
                    key={label}
                    type="button"
                    disabled={!editable}
                    className={`gs-mode-btn ${mode === i ? 'is-selected' : ''}`}
                    onClick={() => {
                      if (mode === i || !onRoleMode) return;
                      sfx('tick', 0.35);
                      onRoleMode(i);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="gs-mode-desc">{MODE_DESCS[mode]}</div>

              {mode === 2 && editable && (
                <div className="gs-quick-row">
                  <span>
                    {keptCount} of {roles.length} special roles kept
                  </span>
                  <button
                    type="button"
                    className="gs-mini"
                    onClick={() => {
                      sfx('tick', 0.3);
                      onSetAllRoles && onSetAllRoles(true);
                    }}
                  >
                    ALL ON
                  </button>
                  <button
                    type="button"
                    className="gs-mini"
                    onClick={() => {
                      sfx('tick', 0.3);
                      onSetAllRoles && onSetAllRoles(false);
                    }}
                  >
                    ALL OFF
                  </button>
                </div>
              )}

              {mode === 1 && (
                <div className="gs-mode-desc">
                  Balanced picks special roles automatically to keep the teams fair. Your kept list is used
                  when you choose Custom.
                </div>
              )}

              <div className="gs-roles">
                {roles.map((r) => {
                  const isCustom = mode === 2;
                  const kept = !r.banned;
                  const on = isCustom ? kept : mode === 1;
                  const pill = isCustom ? (kept ? 'KEEP' : 'REMOVE') : mode === 1 ? 'AUTO' : 'OFF';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className={`gs-role ${on ? 'is-on' : 'is-off'} ${isCustom && editable ? '' : 'is-locked'}`}
                      aria-pressed={isCustom ? kept : undefined}
                      disabled={!isCustom || !editable}
                      onClick={() => {
                        if (!isCustom || !editable) return;
                        sfx('tick', 0.3);
                        onToggleRole && onToggleRole(r.id);
                      }}
                    >
                      <img src={statusImg(r.id)} alt="" draggable="false" />
                      <span className="gs-role-text">
                        <b>{r.name}</b>
                        <em>
                          {FACTION_LABEL[r.faction] || r.faction}
                          {r.special ? ` · ${r.special}` : ''}
                        </em>
                      </span>
                      <span className={`gs-pill ${isCustom ? '' : 'gs-pill--auto'}`}>{pill}</span>
                    </button>
                  );
                })}
              </div>
              <div className="gs-foot-note">
                Basic agents (Service Agent and VIRUS Agent) are always in play.
                {mode !== 2 ? ' Switch to Custom to keep or remove single roles.' : ''}
              </div>
            </>
          ) : (
            <>
              <div className="gs-quick-row">
                <span>
                  {enabledEvents} of {totalEvents} operations ON
                </span>
              </div>
              {presets.length > 0 && (
                <div className="gs-preset-row">
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={!editable}
                      className={`gs-preset ${presetActive(p) ? 'is-selected' : ''}`}
                      onClick={() => {
                        sfx('tick', 0.35);
                        onPreset && onPreset(p.id);
                      }}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
              <div className="gs-ops">
                {events.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    disabled={!editable}
                    className={`gs-op ${e.banned ? 'is-off' : ''}`}
                    aria-pressed={!e.banned}
                    onClick={() => {
                      sfx('tick', 0.3);
                      onToggleEvent && onToggleEvent(e.id);
                    }}
                  >
                    <span className="gs-op-check">{!e.banned ? '✓' : ''}</span>
                    <img src={eventImg(e.id)} alt="" draggable="false" />
                    <span className="gs-op-name">
                      {e.name}
                      {e.hidden ? ' · HIDDEN' : ''}
                    </span>
                  </button>
                ))}
              </div>
              <div className="gs-foot-note">
                Tap an operation to turn it on or off. The game needs at least one operation per player.
              </div>
            </>
          )}
        </div>

        <div className="gs-footer">
          <div className="gs-summary">
            Roles: {modeSummary} · Operations: {enabledEvents} of {totalEvents}
            {notEnoughEvents && (
              <small className="gs-warn">
                Turn on at least {needed} operations to {editable ? 'start' : 'play'} ({enabledEvents} on now).
              </small>
            )}
          </div>
          <button
            type="button"
            className="gs-done"
            onClick={() => {
              sfx('tap', 0.35);
              onClose && onClose();
            }}
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
}
