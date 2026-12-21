import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  engine,
  S,
  STATUS_ICON_IDS,
  EVENT_SETS,
  MAX_PLAYERS,
} from './engine';
import { sfx } from './audio';
import { eventImg, statusImg, uiImg, logoImg, Block } from './ui';

const ICON_SET = new Set(STATUS_ICON_IDS);
const ROT = [-1.4, 1.1, -0.7, 1.5, -1.1, 0.8, -1.6, 0.6, -0.9, 1.2];

function Drawer({ title, subtitle, onClose, children, wide = false, embedded = false }) {
  const content = (
    <div
      className={`drawer ${wide ? 'drawer--wide' : ''} ${embedded ? 'drawer--embedded' : ''}`}
      role="dialog"
      aria-label={title}
    >
      <div className="drawer-head">
        <Block className="drawer-banner">{title}</Block>
        <button type="button" className="drawer-close" aria-label="Close" onClick={onClose}>
          <span />
          <span />
        </button>
      </div>
      {subtitle && <div className="drawer-subtitle">{subtitle}</div>}
      <div className="drawer-body">{children}</div>
    </div>
  );
  if (embedded) return content;
  return (
    <div className="panel-root">
      <div className="panel-backdrop" onClick={onClose} />
      {content}
    </div>
  );
}

function cleanEventName(name) {
  return String(name || '').replace(/\n/g, ' ');
}

/* ------------------------------------------------------------------ */
/* Operations                                                          */
/* ------------------------------------------------------------------ */
export function OperationsDrawer({ mode = 'register', initialSelected, onClose, embedded = false }) {
  const hiddenView = useMemo(
    () => ({
      ID: 'Hidden',
      Name: S.HiddenEventTitle,
      Hidden: true,
      Description: S.HiddenEventDescription,
      isPseudo: true,
    }),
    []
  );
  const [selectedId, setSelectedId] = useState(initialSelected || null);
  const played = [];
  for (const ev of engine.events) {
    if (ev && !played.some((e) => e.ID === ev.ID)) played.push(ev);
  }
  const enabledList = engine.eventData.filter((e) => !e.Banned);
  const gameList = played.length > 0 ? played : enabledList;
  const selected =
    (selectedId === 'Hidden' && hiddenView) ||
    engine.eventData.find((e) => e.ID === selectedId) ||
    (mode === 'game' ? gameList[0] : enabledList[0]) ||
    engine.eventData[0];

  useEffect(() => {
    if (!selectedId) {
      if (mode === 'game' && gameList.length > 0) setSelectedId(gameList[0].ID);
      else setSelectedId(engine.eventData[0]?.ID || null);
    }
  }, [mode, selectedId, gameList.length]);

  const isRegister = mode === 'register';
  const packs = EVENT_SETS.filter((s) => s.IsPack);
  const presets = EVENT_SETS.filter((s) => s.IsPreset);

  const select = (id) => {
    sfx('tick', 0.3);
    setSelectedId(id);
  };

  const detailName = selected.isPseudo ? selected.Name : cleanEventName(selected.Name);
  const detailDesc = engine.replacePlaceholders(selected.Description || '', true);
  const detailCard = (
    <div className="detail-card">
      <div className="detail-card-head">
        <div className="detail-thumb">
          <img src={eventImg(selected.isPseudo ? 'Hidden' : selected.ID)} alt="" draggable="false" />
        </div>
        <div className="detail-title">
          <small>SECRET INTEL</small>
          <b>{detailName}</b>
        </div>
      </div>
      <p className="detail-desc">{detailDesc}</p>
      {isRegister && !selected.isPseudo && (
        <button
          type="button"
          className="detail-action"
          onClick={() => {
            sfx('tick', 0.35);
            engine.toggleEventBanned(selected.ID);
          }}
        >
          {selected.Banned ? S.EventEnable : S.EventDisable}
        </button>
      )}
    </div>
  );

  return (
    <Drawer
      title="OPERATIONS"
      subtitle={isRegister ? 'Choose operations' : 'Active operations'}
      onClose={onClose}
      wide
      embedded={embedded}
    >
      {isRegister && (
        <>
          <div className="mini-banner">Presets</div>
          <div className="preset-row">
            {presets.map((p) => {
              const ids = p.All ? engine.eventData.map((e) => e.ID) : p.Events || [];
              const active =
                engine.eventData.every((e) => e.Banned === !ids.includes(e.ID));
              return (
                <button
                  key={p.ID}
                  type="button"
                  className={`preset-btn ${active ? 'is-selected' : ''}`}
                  onClick={() => {
                    sfx('tick', 0.35);
                    engine.applyPreset(p.ID);
                  }}
                >
                  {p.Name}
                </button>
              );
            })}
          </div>
        </>
      )}

      {!isRegister && detailCard}

      {isRegister ? (
        packs.map((pack) => (
          <div className="ops-pack" key={pack.ID}>
            <div className="mini-banner mini-banner--pack"> {pack.Name.toLowerCase()}</div>
            <div className="ops-grid">
              {(pack.Events || engine.eventData.map((e) => e.ID)).map((id) => {
                const ev = engine.eventData.find((e) => e.ID === id);
                if (!ev) return null;
                const sel = selectedId === ev.ID;
                return (
                  <button
                    key={ev.ID}
                    type="button"
                    className={`ops-entry ${sel ? 'is-selected' : ''} ${ev.Banned ? 'is-banned' : ''}`}
                    onClick={() => select(ev.ID)}
                  >
                    <span className="ops-check">{!ev.Banned && '✓'}</span>
                    <span className="ops-thumb">
                      <img src={eventImg(ev.ID)} alt="" draggable="false" />
                    </span>
                    <span className="ops-entry-name">
                      {cleanEventName(ev.Name)}
                      {ev.Hidden ? <i className="tag-hidden">HIDDEN</i> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))
      ) : (
        <div className="ops-pack">
          <div className="mini-banner mini-banner--pack">
            {played.length > 0 ? `Operations this game (${played.length})` : 'Operations in the deck'}
          </div>
          <div className="ops-grid ops-grid--game">
            {gameList.map((ev) => {
              const sel = selectedId === ev.ID || (selectedId === 'Hidden' && ev.Hidden);
              return (
                <button
                  key={ev.ID}
                  type="button"
                  className={`ops-entry ${sel ? 'is-selected' : ''}`}
                  onClick={() => select(ev.ID)}
                >
                  <span className="ops-thumb">
                    <img src={eventImg(ev.ID)} alt="" draggable="false" />
                  </span>
                  <span className="ops-entry-name">
                    {cleanEventName(ev.Name)}
                    {ev.Hidden ? <i className="tag-hidden">HIDDEN</i> : null}
                  </span>
                </button>
              );
            })}
            {gameList.length === 0 && (
              <div className="empty-note">No operations are active.</div>
            )}
          </div>
        </div>
      )}

      {isRegister && detailCard}
    </Drawer>
  );
}

/* ------------------------------------------------------------------ */
/* Roles                                                               */
/* ------------------------------------------------------------------ */
export function RolesDrawer({ mode = 'register', onClose, embedded = false }) {
  const specialRoles = engine.roleData.filter((r) => !r.Basic);
  const [selectedId, setSelectedId] = useState(
    (specialRoles.find((r) => engine.isRoleEnabled(r)) || specialRoles[0])?.ID || null
  );
  const selected = specialRoles.find((r) => r.ID === selectedId) || specialRoles[0];
  const isRegister = mode === 'register';
  const modeLabels = ['Off', 'Balanced', 'Custom'];
  const modeDescriptions = [S.RoleSelectionOff, S.RoleSelectionBalanced, S.RoleSelectionCustom];
  const enabledCount = specialRoles.filter((r) => engine.isRoleEnabled(r)).length;

  return (
    <Drawer title="ROLES" subtitle={isRegister ? 'Role settings' : 'Roles in play'} onClose={onClose} embedded={embedded}>
      {isRegister ? (
        <>
          <div className="mini-banner">Role settings</div>
          <div className="role-mode-row">
            {modeLabels.map((label, i) => (
              <button
                key={label}
                type="button"
                className={`role-mode-btn ${engine.roleSelection === i ? 'is-selected' : ''}`}
                onClick={() => {
                  sfx('tick', 0.35);
                  engine.setRoleSelection(i);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="role-mode-desc">{modeDescriptions[engine.roleSelection]}</div>
          <div className="mini-banner">Roles</div>
          <div className="roles-grid">
            {specialRoles.map((r) => {
              const enabled = engine.isRoleEnabled(r);
              const sel = selected && selected.ID === r.ID;
              return (
                <button
                  key={r.ID}
                  type="button"
                  className={`role-entry ${sel ? 'is-selected' : ''} ${enabled ? '' : 'is-off'}`}
                  onClick={() => {
                    sfx('tick', 0.3);
                    setSelectedId(r.ID);
                  }}
                >
                  <img src={statusImg(r.ID)} alt="" draggable="false" />
                  <span>{r.Name}</span>
                  {!enabled && <i className="role-off-tag">off</i>}
                </button>
              );
            })}
          </div>
        </>
      ) : (
        <>
          <div className="mini-banner">Roles in play</div>
          {enabledCount === 0 ? (
            <div className="empty-note">{S.RoleSelectionOff}</div>
          ) : (
            <div className="roles-grid">
              {specialRoles
                .filter((r) => engine.isRoleEnabled(r))
                .map((r) => (
                  <button
                    key={r.ID}
                    type="button"
                    className={`role-entry ${selected && selected.ID === r.ID ? 'is-selected' : ''}`}
                    onClick={() => {
                      sfx('tick', 0.3);
                      setSelectedId(r.ID);
                    }}
                  >
                    <img src={statusImg(r.ID)} alt="" draggable="false" />
                    <span>{r.Name}</span>
                  </button>
                ))}
            </div>
          )}
        </>
      )}

      {selected && (isRegister || engine.isRoleEnabled(selected)) && (
        <div className="detail-card">
          <div className="detail-card-head">
            <div className="detail-thumb detail-thumb--role">
              <img src={statusImg(selected.ID)} alt="" draggable="false" />
            </div>
            <div className="detail-title">
              <small>SECRET INTEL</small>
              <b>{selected.Name}</b>
            </div>
          </div>
          <p className="detail-desc">{selected.Special}</p>
          {isRegister && engine.roleSelection === 2 && (
            <button
              type="button"
              className="detail-action"
              onClick={() => {
                sfx('tick', 0.35);
                engine.toggleRoleBanned(selected.ID);
              }}
            >
              {selected.Banned ? S.EventEnable : S.EventDisable}
            </button>
          )}
        </div>
      )}
    </Drawer>
  );
}

/* ------------------------------------------------------------------ */
/* Icon reference                                                      */
/* ------------------------------------------------------------------ */
export function IconReferenceDrawer({ initialSelected, onClose, embedded = false }) {
  const list = useMemo(
    () =>
      engine.statusData.filter(
        (s) => s.Description && !s.DoNotDisplay && ICON_SET.has(s.ID)
      ),
    []
  );
  const pickInitial = () => {
    if (initialSelected) {
      const found = list.find((s) => s.ID === initialSelected);
      if (found) return found.ID;
      const ref = engine.statusData.find((s) => s.ID === initialSelected);
      if (ref && ref.ReferTo) {
        const f2 = list.find((s) => s.ID === ref.ReferTo);
        if (f2) return f2.ID;
      }
    }
    return list.find((s) => s.ID === 'Dead')?.ID || list[0]?.ID || null;
  };
  const [selectedId, setSelectedId] = useState(pickInitial);
  const selected = list.find((s) => s.ID === selectedId) || list[0];
  return (
    <Drawer title="Icon References" onClose={onClose} embedded={embedded}>
      {selected && (
        <div className="detail-card detail-card--status">
          <div className="detail-card-head">
            <div className="detail-thumb detail-thumb--status">
              <img src={statusImg(selected.ID)} alt="" draggable="false" />
            </div>
            <div className="detail-title">
              <small>SECRET INTEL</small>
              <b>{selected.Name}</b>
            </div>
          </div>
          <p className="detail-desc">{selected.Description}</p>
        </div>
      )}
      <div className="mini-banner">Icons</div>
      <div className="status-grid">
        {list.map((s) => {
          const sel = selected && s.ID === selected.ID;
          return (
            <button
              key={s.ID}
              type="button"
              className={`status-entry ${sel ? 'is-selected' : ''}`}
              title={s.Name}
              onClick={() => {
                sfx('tick', 0.3);
                setSelectedId(s.ID);
              }}
            >
              <img src={statusImg(s.ID)} alt={s.Name} draggable="false" />
              {sel && <img className="status-entry-indicator" src={uiImg('selection_indicator')} alt="" />}
              <span>{s.Name}</span>
            </button>
          );
        })}
      </div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ */
/* Rules (settings/menu pull-tab)                                      */
/* ------------------------------------------------------------------ */
export function RulesDrawer({ onClose, embedded = false }) {
  const pages = [S.RulesPage1, S.RulesPage2, S.RulesPage3, S.RulesPage4, S.RulesPage5];
  const [page, setPage] = useState(0);
  return (
    <Drawer title="RULES" onClose={onClose} embedded={embedded}>
      <div className="rules-title-art">
        <Block className="r-art r-art--triple">Triple</Block>
        <Block className="r-art r-art--agent">Agent!</Block>
      </div>
      <Block className="rules-card">
        <p>{pages[page]}</p>
      </Block>
      <div className="rules-nav">
        <button
          type="button"
          className="rules-nav-btn"
          disabled={page === 0}
          onClick={() => {
            sfx('page', 0.35);
            setPage((p) => Math.max(0, p - 1));
          }}
        >
          Prev
        </button>
        <div className="rules-dots">
          {pages.map((_, i) => (
            <button
              key={i}
              type="button"
              className={`rules-dot ${i === page ? 'is-on' : ''}`}
              aria-label={`Page ${i + 1}`}
              onClick={() => {
                sfx('page', 0.3);
                setPage(i);
              }}
            />
          ))}
        </div>
        <button
          type="button"
          className="rules-nav-btn"
          disabled={page === pages.length - 1}
          onClick={() => {
            sfx('page', 0.35);
            setPage((p) => Math.min(pages.length - 1, p + 1));
          }}
        >
          Next
        </button>
      </div>
      <div className="drawer-hint">Read the rules... ...or skip them!</div>
    </Drawer>
  );
}

/* ------------------------------------------------------------------ */
/* How to play (overview, shown on first launch)                       */
/* ------------------------------------------------------------------ */
export function OverviewDrawer({ onClose, embedded = false }) {
  const cards = [
    { n: 1, img: uiImg('pair') },
    { n: 2, img: uiImg('file') },
    { n: 3, img: eventImg('OneRandom') },
    { n: 4, img: eventImg('Hidden') },
    { n: 5, img: uiImg('imprisoned') },
    { n: 6, img: logoImg('logosTogether') },
    { n: 7, img: uiImg('playAgainMenuIcon') },
  ];
  const close = () => {
    engine.markOverviewSeen();
    onClose();
  };
  return (
    <Drawer title={S.FirstTimeUpper} onClose={close} embedded={embedded}>
      <div className="overview-list">
        {cards.map((c, i) => (
          <Block
            className={`overview-card ${i % 2 === 1 ? 'overview-card--flip' : ''}`}
            key={c.n}
            style={{ ['--rot']: `${ROT[i % ROT.length] * 0.6}deg` }}
          >
            <div className="overview-thumb">
              <img src={c.img} alt="" draggable="false" />
            </div>
            <div className="overview-copy">
              <h4>{S[`Rules-${c.n}-Title`]}</h4>
              <p>{S[`Rules-${c.n}-Body`]}</p>
            </div>
          </Block>
        ))}
      </div>
      <div className="overview-footer">
        <span>{S.FirstTimeLower}</span>
        <button
          type="button"
          className="overview-rules-btn"
          onClick={() => {
            sfx('page', 0.35);
            window.dispatchEvent(new CustomEvent('ta-open-panel', { detail: { type: 'rules' } }));
          }}
        >
          <img src={uiImg('rulesMenuIcon_0_sprite')} alt="" draggable="false" />
        </button>
      </div>
      <button type="button" className="overview-play-btn" onClick={close}>
        play!
      </button>
    </Drawer>
  );
}
