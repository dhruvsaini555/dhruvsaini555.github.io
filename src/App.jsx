import React, { useCallback, useEffect, useRef, useState } from 'react';
import { engine, EVENT_SETS } from './engine';
import { sfx, unlockAudio } from './audio';
import { HoldFinger, ScreenTimer, uiImg } from './ui';
import {
  TitleScreen,
  RegisterScreen,
  BriefingScreen,
  RoleGuardScreen,
  RoleScreen,
  EventStartScreen,
  EventDescriptionScreen,
  EventWaitingScreen,
} from './screens';
import {
  EventScreen,
  DetectorResultScreen,
  UndercoverResultScreen,
  InfoForTwoResultsScreen,
  ShareResultScreen,
  VoteScreen,
} from './events';
import {
  VoteStartScreen,
  VoteGuardScreen,
  VoteResultsScreen,
  PlayerResultScreen,
  EndScreen,
} from './results';
import { LandingScreen, OnlineApp } from './online';
import { GameSettingsPanel } from './settings';
import {
  OperationsDrawer,
  RolesDrawer,
  IconReferenceDrawer,
  RulesDrawer,
  OverviewDrawer,
} from './menus';

const STAGE_W = 1080;
const STAGE_H = 1920;

function localSettingsData() {
  const roles = engine.roleData
    .filter((r) => !r.Basic)
    .map((r) => ({
      id: r.ID,
      name: r.Name,
      faction: r.Faction,
      special: r.Special || '',
      banned: !!r.Banned,
    }));
  const events = engine.eventData.map((e) => ({
    id: e.ID,
    name: String(e.Name || '').replace(/\n/g, ' ').trim(),
    hidden: !!e.Hidden,
    banned: !!e.Banned,
  }));
  const allIds = engine.eventData.map((e) => e.ID);
  return {
    roleMode: engine.roleSelection,
    roles,
    events,
    presets: EVENT_SETS.filter((s) => s.IsPreset).map((p) => ({
      id: p.ID,
      name: p.Name,
      ids: p.All ? allIds : p.Events || [],
    })),
    enabledEvents: events.filter((e) => !e.banned).length,
    totalEvents: events.length,
  };
}

function computeViewport() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const desktop = vw >= 960 && vw / vh >= 1.25;
  const fitScale = Math.max(0.05, Math.min(vw / STAGE_W, vh / STAGE_H));
  const fitW = STAGE_W * fitScale;
  const fitH = STAGE_H * fitScale;
  if (desktop) {
    const padX = 28;
    const gap = 34;
    const padY = 18;
    const scale = Math.max(
      0.2,
      Math.min((vh - padY * 2) / STAGE_H, (vw - padX * 2 - 380 - gap) / STAGE_W)
    );
    const stageW = STAGE_W * scale;
    const stageH = STAGE_H * scale;
    const sideW = Math.max(380, Math.min(920, vw - padX * 2 - stageW - gap));
    return { desktop, scale, stageW, stageH, sideW, fitScale, fitW, fitH };
  }
  return { desktop, scale: fitScale, stageW: fitW, stageH: fitH, sideW: 0, fitScale, fitW, fitH };
}

function useViewport() {
  const [vp, setVp] = useState(computeViewport);
  useEffect(() => {
    const update = () => setVp(computeViewport());
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);
  return vp;
}

function ScreenBody({ screen }) {
  switch (screen) {
    case 'title':
      return <TitleScreen />;
    case 'register':
      return <RegisterScreen />;
    case 'briefing':
      return <BriefingScreen />;
    case 'roleGuard':
      return <RoleGuardScreen />;
    case 'role':
      return <RoleScreen />;
    case 'eventStart':
      return <EventStartScreen />;
    case 'eventDescription':
      return <EventDescriptionScreen />;
    case 'event':
      return <EventScreen />;
    case 'detectorResult':
      return <DetectorResultScreen />;
    case 'undercoverResult':
      return <UndercoverResultScreen />;
    case 'infoForTwoResults':
      return <InfoForTwoResultsScreen />;
    case 'shareResult':
      return <ShareResultScreen />;
    case 'waiting':
      return <EventWaitingScreen />;
    case 'voteStart':
      return <VoteStartScreen />;
    case 'voteGuard':
      return <VoteGuardScreen />;
    case 'vote':
      return <VoteScreen />;
    case 'voteResults':
      return <VoteResultsScreen />;
    case 'playerResult':
      return <PlayerResultScreen />;
    case 'end':
      return <EndScreen />;
    default:
      return null;
  }
}

function IdleDeck({ mode, openPanel }) {
  const isRegister = mode === 'register';
  const enabledOps = engine.eventData.filter((e) => !e.Banned).length;
  const roleMode = ['Off', 'Balanced', 'Custom'][engine.roleSelection];
  const activeRoles = engine.roleData.filter((r) => !r.Basic && engine.isRoleEnabled(r)).length;
  const typedAgents = engine.registerEntries.filter((n) => n.trim().length > 0).length;
  const agents = engine.players.length || typedAgents;
  return (
    <div className="idle-deck">
      <p className="idle-lead">Hold the fingerprint button in the game board to continue.</p>
      <div className="idle-grid">
        <div className="idle-stat">
          <b>{agents || '–'}</b>
          <span>agents registered</span>
        </div>
        <div className="idle-stat">
          <b>
            {enabledOps}/{engine.eventData.length}
          </b>
          <span>operations enabled</span>
        </div>
        <div className="idle-stat">
          <b>{roleMode}</b>
          <span>{activeRoles} special roles active</span>
        </div>
      </div>
      <div className="mini-banner">Menus</div>
      <div className="idle-actions">
        <button type="button" className="idle-btn" onClick={() => openPanel('ops')}>
          <img src={uiImg('folder')} alt="" />
          <span>Operations</span>
        </button>
        <button type="button" className="idle-btn" onClick={() => openPanel('roles')}>
          <img src={uiImg('rolesTabMan')} alt="" />
          <span>Roles</span>
        </button>
        {isRegister ? (
          <button type="button" className="idle-btn" onClick={() => openPanel('overview')}>
            <img src={uiImg('bang')} alt="" />
            <span>How to play</span>
          </button>
        ) : (
          <button type="button" className="idle-btn" onClick={() => openPanel('reference')}>
            <img src={uiImg('questionIcon')} alt="" />
            <span>Icon reference</span>
          </button>
        )}
        <button type="button" className="idle-btn" onClick={() => openPanel('rules')}>
          <img src={uiImg('rulesMenuIcon_0_sprite')} alt="" />
          <span>Rules</span>
        </button>
      </div>
      <p className="idle-hint">Open a tab to check the operations, roles, icons and rules.</p>
    </div>
  );
}

function SidePanel({ mode, panel, openPanel, closePanel, style }) {
  const isRegister = mode === 'register';
  const tabs = [
    { type: 'ops', label: 'Operations', icon: uiImg('folder') },
    { type: 'roles', label: 'Roles', icon: uiImg('rolesTabMan'), hidden: !isRegister && engine.roleSelection === 0 },
    { type: 'overview', label: 'How to play', icon: uiImg('bang'), hidden: !isRegister },
    { type: 'reference', label: 'Icons', icon: uiImg('questionIcon'), hidden: isRegister },
    { type: 'rules', label: 'Rules', icon: uiImg('rulesMenuIcon_0_sprite') },
  ];
  const embedded = true;
  return (
    <aside className="desk-side" style={style} aria-label="Game menus">
      <div className="desk-brand">
        <span className="desk-brand-word">Triple</span>
        <span className="desk-brand-word desk-brand-word--agent">Agent!</span>
      </div>
      <div className="side-tabs" role="tablist">
        {tabs
          .filter((t) => !t.hidden)
          .map((t) => (
            <button
              key={t.type}
              type="button"
              role="tab"
              aria-selected={panel?.type === t.type}
              className={`side-tab ${panel?.type === t.type ? 'is-active' : ''}`}
              onClick={() => openPanel(t.type)}
            >
              <img src={t.icon} alt="" draggable="false" />
              <span>{t.label}</span>
            </button>
          ))}
      </div>
      <div className="side-body" key={panel?.type || 'idle'}>
        {panel?.type === 'ops' && (
          <OperationsDrawer
            embedded={embedded}
            mode={panel.game ? 'game' : mode}
            initialSelected={panel.selected}
            onClose={closePanel}
          />
        )}
        {panel?.type === 'roles' && (
          <RolesDrawer embedded={embedded} mode={mode} onClose={closePanel} />
        )}
        {panel?.type === 'reference' && (
          <IconReferenceDrawer
            embedded={embedded}
            initialSelected={panel.selected}
            onClose={closePanel}
          />
        )}
        {panel?.type === 'rules' && <RulesDrawer embedded={embedded} onClose={closePanel} />}
        {panel?.type === 'overview' && <OverviewDrawer embedded={embedded} onClose={closePanel} />}
        {!panel && <IdleDeck mode={mode} openPanel={openPanel} />}
      </div>
    </aside>
  );
}

export default function App() {
  const [, setVersion] = useState(0);
  const [appMode, setAppMode] = useState('landing'); // 'landing' | 'online' | 'local'
  const [panel, setPanel] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const vp = useViewport();
  const gestureRef = useRef(false);
  const prevNonceRef = useRef(engine.state.nonce);
  const screen = engine.state.screen;
  const nonce = engine.state.nonce;

  useEffect(() => {
    return engine.subscribe(() => setVersion((v) => v + 1));
  }, []);

  // Screen changes: close drawers and play a transition sound.
  useEffect(() => {
    if (prevNonceRef.current !== nonce) {
      prevNonceRef.current = nonce;
      setPanel(null);
      setSettingsOpen(false);
      if (gestureRef.current) sfx('whoosh', 0.16);
    }
  }, [nonce]);

  useEffect(() => {
    if (appMode !== 'local') setSettingsOpen(false);
  }, [appMode]);

  // First launch: show the "How to play" overview on the register screen.
  useEffect(() => {
    if (screen === 'register' && !engine.save.stats.overviewSeen && !engine._overviewAuto) {
      engine._overviewAuto = true;
      const id = setTimeout(() => {
        if (engine.state.screen === 'register' && !engine.save.stats.overviewSeen) {
          setPanel({ type: 'overview' });
        }
      }, 520);
      return () => clearTimeout(id);
    }
  }, [screen]);

  // Panels can be opened from anywhere (e.g. history rows, status icons).
  useEffect(() => {
    const handler = (e) => {
      const detail = e.detail || {};
      if (detail.type) {
        if (detail.type === 'overview') engine.markOverviewSeen();
        setPanel({ ...detail });
      }
    };
    window.addEventListener('ta-open-panel', handler);
    return () => window.removeEventListener('ta-open-panel', handler);
  }, []);

  // Local register screen: open the shared Roles & Operations settings.
  useEffect(() => {
    const handler = () => {
      engine.markOverviewSeen();
      setPanel(null);
      setSettingsOpen(true);
    };
    window.addEventListener('ta-open-settings', handler);
    return () => window.removeEventListener('ta-open-settings', handler);
  }, []);

  const onFirstGesture = () => {
    if (!gestureRef.current) {
      gestureRef.current = true;
      engine.gestureSeen = true;
    }
    unlockAudio();
  };

  const openPanel = useCallback((type) => {
    sfx('page', 0.35);
    if (type === 'overview') engine.markOverviewSeen();
    setPanel((p) => (p && p.type === type ? null : { type }));
  }, []);

  const closePanel = useCallback(() => setPanel(null), []);

  const mode = screen === 'register' ? 'register' : 'game';
  const isRegister = screen === 'register';
  const showSpyTab = isRegister || engine.roleSelection !== 0;
  const holdEnabled = engine.fingerEnabled() && !panel && !settingsOpen;

  const stage = (
    <div className="stage-wrap" style={{ width: vp.stageW, height: vp.stageH }}>
      <div className="stage" style={{ transform: `scale(${vp.scale})` }} data-screen={screen}>
        <div className="screen-root" key={nonce}>
          <ScreenBody screen={screen} />
        </div>

        {!vp.desktop && screen !== 'title' && (
          <div className="tabs-layer">
            {isRegister && (
              <button
                type="button"
                className="pull-tab pull-tab--left"
                aria-label="Rules and menu"
                onClick={() => openPanel('rules')}
              >
                <span className="hamburger">
                  <i />
                  <i />
                  <i />
                </span>
              </button>
            )}
            <div className="right-tabs">
              <button
                type="button"
                className="pull-tab"
                aria-label="Operations menu"
                onClick={() => openPanel('ops')}
              >
                <img className="tab-ic tab-ic--fill" src={uiImg('folder')} alt="" draggable="false" />
              </button>
              {showSpyTab && (
                <button
                  type="button"
                  className="pull-tab"
                  aria-label="Roles menu"
                  onClick={() => openPanel('roles')}
                >
                  <img className="tab-ic tab-ic--fill" src={uiImg('rolesTabMan')} alt="" draggable="false" />
                </button>
              )}
              {isRegister && (
                <button
                  type="button"
                  className="pull-tab"
                  aria-label="How to play"
                  onClick={() => openPanel('overview')}
                >
                  <img className="tab-ic tab-ic--fill" src={uiImg('bang')} alt="" draggable="false" />
                </button>
              )}
              {!isRegister && (
                <button
                  type="button"
                  className="pull-tab"
                  aria-label="Icon reference"
                  onClick={() => openPanel('reference')}
                >
                  <img className="tab-ic tab-ic--fill" src={uiImg('questionIcon')} alt="" draggable="false" />
                </button>
              )}
            </div>
          </div>
        )}

        <ScreenTimer />

        {screen !== 'end' && <HoldFinger enabled={holdEnabled} onComplete={() => engine.continue()} />}

        {!vp.desktop && panel?.type === 'ops' && (
          <OperationsDrawer
            mode={panel.game ? 'game' : mode}
            initialSelected={panel.selected}
            onClose={closePanel}
          />
        )}
        {!vp.desktop && panel?.type === 'roles' && (
          <RolesDrawer mode={mode} onClose={closePanel} />
        )}
        {!vp.desktop && panel?.type === 'reference' && (
          <IconReferenceDrawer initialSelected={panel.selected} onClose={closePanel} />
        )}
        {!vp.desktop && panel?.type === 'rules' && <RulesDrawer onClose={closePanel} />}
        {!vp.desktop && panel?.type === 'overview' && <OverviewDrawer onClose={closePanel} />}

        {screen === 'register' && settingsOpen && (
          <GameSettingsPanel
            data={localSettingsData()}
            playerCount={Math.max(
              5,
              engine.registerEntries.filter((n) => String(n).trim().length > 0).length
            )}
            onRoleMode={(mode) => engine.setRoleSelection(mode)}
            onToggleRole={(id) => engine.toggleRoleBanned(id)}
            onSetAllRoles={(enabled) => engine.setAllRolesEnabled(enabled)}
            onToggleEvent={(id) => engine.toggleEventBanned(id)}
            onPreset={(presetId) => engine.applyPreset(presetId)}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </div>
    </div>
  );

  const centeredFrame = (key, child) => (
    <div className="stage-wrap" style={{ width: vp.fitW, height: vp.fitH }}>
      <div className="stage" style={{ transform: `scale(${vp.fitScale})` }} data-screen={key}>
        <div className="screen-root" key={key}>
          {child}
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`app-viewport ${vp.desktop ? 'is-desktop' : ''}`}
      onPointerDownCapture={onFirstGesture}
    >
      {appMode === 'landing' &&
        (vp.desktop ? (
          <div className="web-shell" data-web="landing">
            <LandingScreen
              onOnline={() => setAppMode('online')}
              onLocal={() => setAppMode('local')}
            />
          </div>
        ) : (
          centeredFrame(
            'landing',
            <LandingScreen
              onOnline={() => setAppMode('online')}
              onLocal={() => setAppMode('local')}
            />
          )
        ))}
      {appMode === 'online' &&
        (vp.desktop ? (
          <div className="web-shell" data-web="online">
            <OnlineApp onExit={() => setAppMode('landing')} />
          </div>
        ) : (
          centeredFrame('online', <OnlineApp onExit={() => setAppMode('landing')} />)
        ))}
      {appMode === 'local' &&
        (vp.desktop ? (
          <div className="desk-frame">
            {stage}
            <SidePanel
              mode={mode}
              panel={panel}
              openPanel={openPanel}
              closePanel={closePanel}
              style={{ width: vp.sideW, height: vp.stageH }}
            />
          </div>
        ) : (
          stage
        ))}
    </div>
  );
}
