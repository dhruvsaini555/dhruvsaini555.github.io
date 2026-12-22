// Host-authoritative online game controller.
// The host runs the existing engine in manual mode and builds a private view
// for each player. No server is needed: views travel over WebRTC data channels.
import { engine, Player, S, STATUS_ICON_IDS, EVENT_SETS } from './engine';

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 9;
const NAME_MAX = 18;
const ICON_SET = new Set(STATUS_ICON_IDS);
const READY_PHASES = ['briefing', 'role', 'opIntro', 'discussion', 'voteReveal', 'playerResult'];

export function cleanName(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

const cleanEventName = (n) => String(n || '').replace(/\n/g, ' ').trim();

export class OnlineHost {
  constructor(opts = {}) {
    this.code = opts.code || '';
    this.phase = 'lobby';
    this.players = []; // { id, name, offline }
    this.ready = new Set();
    this.opIndex = 0;
    this.votesDone = 0;
    this.voteTotal = 0;
    this.reveal = null;
    this.result = null;
    this.endData = null;
    this.onUpdate = null;
    this._saved = null;
    this.roleSelection = 1; // 0 Off, 1 Balanced, 2 Custom
    this.bannedRoles = new Set();
    this.bannedEvents = new Set();
  }

  connected() {
    return this.players.filter((p) => !p.offline);
  }

  hostRecord() {
    return this.players[0] || null;
  }

  recordById(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  engineIndexOf(player) {
    return engine.players.indexOf(player);
  }

  recordForEnginePlayer(player) {
    if (!player) return null;
    const idx = this.engineIndexOf(player);
    return idx >= 0 ? this.players[idx] || null : null;
  }

  idForEnginePlayer(player) {
    return this.recordForEnginePlayer(player)?.id || null;
  }

  // ---------- lobby ----------
  addPlayer(id, rawName, peerId = '') {
    if (this.phase !== 'lobby') return { ok: false, error: 'This game has already started.' };
    const name = cleanName(rawName);
    if (!name) return { ok: false, error: 'Enter your name first.' };
    if (this.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      return { ok: false, error: 'That name is already taken in this room.' };
    }
    if (this.players.length >= MAX_PLAYERS) {
      return { ok: false, error: `This room is full (${MAX_PLAYERS} players max).` };
    }
    this.players.push({ id, name, offline: false, peerId });
    this.publish();
    return { ok: true, name };
  }

  removePlayer(id) {
    const rec = this.recordById(id);
    if (!rec || rec.offline) return;
    if (this.phase === 'lobby') {
      this.players = this.players.filter((p) => p.id !== id);
      this.publish();
      return;
    }
    rec.offline = true;
    if (READY_PHASES.includes(this.phase)) {
      this._maybeAdvanceReady();
      return;
    }
    if (this.phase === 'opEvent' || this.phase === 'opResult') {
      const activeId = this.idForEnginePlayer(engine.activePlayer);
      if (activeId === id) {
        this.opIndex++;
        this.beginOp();
        return;
      }
      this.publish();
      return;
    }
    if (this.phase === 'voteTurn') {
      const activeId = this.idForEnginePlayer(engine.activePlayer);
      if (activeId === id) {
        const pk = engine.state.picker;
        if (pk && !pk.defector && pk.list.length) pk.picked = [pk.list[0]];
        this.votesDone++;
        engine.finishVote();
        this.afterVoteAdvance();
        return;
      }
      this.publish();
      return;
    }
    this.publish();
  }

  resetLobby() {
    engine.manual = false;
    engine.clearTimer();
    this.players = this.players.filter((p) => !p.offline);
    this.ready = new Set();
    this.opIndex = 0;
    this.votesDone = 0;
    this.voteTotal = 0;
    this.reveal = null;
    this.result = null;
    this.endData = null;
    this.phase = 'lobby';
    this.publish();
  }

  publish() {
    if (this.onUpdate) this.onUpdate();
  }

  // ---------- actions ----------
  handleAction(playerId, action, data) {
    const rec = this.recordById(playerId);
    if (!rec || rec.offline) return;
    switch (action) {
      case 'start':
        if (playerId === this.hostRecord()?.id) this.startGame();
        break;
      case 'playAgain':
        if (playerId === this.hostRecord()?.id) this.resetLobby();
        break;
      case 'setRoleSelection':
        if (playerId === this.hostRecord()?.id) this.setRoleSelection(data?.mode);
        break;
      case 'toggleRole':
        if (playerId === this.hostRecord()?.id) this.toggleRole(data?.roleId);
        break;
      case 'toggleEvent':
        if (playerId === this.hostRecord()?.id) this.toggleEvent(data?.eventId);
        break;
      case 'applyEventPreset':
        if (playerId === this.hostRecord()?.id) this.applyEventPreset(data?.presetId);
        break;
      case 'ready':
        this.onReady(playerId);
        break;
      case 'submitEvent':
        this.onSubmitEvent(playerId, data);
        break;
      case 'continueResult':
        this.onContinueResult(playerId);
        break;
      case 'vote':
        this.onVote(playerId, data);
        break;
      default:
        break;
    }
  }

  onReady(playerId) {
    if (!READY_PHASES.includes(this.phase)) return;
    this.ready.add(playerId);
    this._maybeAdvanceReady();
  }

  _maybeAdvanceReady() {
    if (!READY_PHASES.includes(this.phase)) return;
    const conn = this.connected();
    if (conn.length === 0 || !conn.every((p) => this.ready.has(p.id))) {
      this.publish();
      return;
    }
    switch (this.phase) {
      case 'briefing':
        this.startRoles();
        break;
      case 'role':
        this.startOps();
        break;
      case 'opIntro':
        this.startOpEvent();
        break;
      case 'discussion':
        this.startVoting();
        break;
      case 'voteReveal':
        this.startPlayerResult();
        break;
      case 'playerResult':
        this.startEnd();
        break;
      default:
        this.publish();
    }
  }

  // ---------- lobby role settings ----------
  setRoleSelection(mode) {
    if (this.phase !== 'lobby') return;
    if (mode !== 0 && mode !== 1 && mode !== 2) return;
    this.roleSelection = mode;
    this.publish();
  }

  toggleRole(roleId) {
    if (this.phase !== 'lobby') return;
    const role = engine.roleData.find((r) => r.ID === roleId && !r.Basic);
    if (!role) return;
    if (this.roleSelection !== 2) this.roleSelection = 2;
    if (this.bannedRoles.has(roleId)) this.bannedRoles.delete(roleId);
    else this.bannedRoles.add(roleId);
    this.publish();
  }

  toggleEvent(eventId) {
    if (this.phase !== 'lobby') return;
    const ev = engine.eventData.find((e) => e.ID === eventId);
    if (!ev) return;
    if (this.bannedEvents.has(eventId)) this.bannedEvents.delete(eventId);
    else this.bannedEvents.add(eventId);
    this.publish();
  }

  applyEventPreset(presetId) {
    if (this.phase !== 'lobby') return;
    const preset = EVENT_SETS.find((s) => s.ID === presetId && s.IsPreset);
    if (!preset) return;
    const keep = preset.All ? engine.eventData.map((e) => e.ID) : preset.Events || [];
    this.bannedEvents = new Set(engine.eventData.filter((e) => !keep.includes(e.ID)).map((e) => e.ID));
    this.publish();
  }

  // ---------- game start ----------
  startGame() {
    if (this.phase !== 'lobby') return;
    if (this.players.length < MIN_PLAYERS) return;

    // Prepare the engine without changing the host's saved local settings.
    const savedBannedEvents = [...this.players.length ? engine.save.bannedEvents || [] : []];
    const savedBannedRoles = [...engine.save.bannedRoles || []];
    const savedRoleSelection = engine.save.roleSelection;
    this._saved = { savedBannedEvents, savedBannedRoles, savedRoleSelection };

    engine.manual = true;
    engine.clearTimer();
    engine.players = this.players.map((p) => new Player(p.name));
    engine.players.forEach((p) => {
      p.engine = engine;
    });
    engine.eventData.forEach((e) => {
      e.Banned = false;
    });
    // Apply the host's lobby deselections to the engine.
    for (const id of this.bannedEvents) {
      const e = engine.eventData.find((ev) => ev.ID === id);
      if (e) e.Banned = true;
    }
    engine.roleData.forEach((r) => {
      r.Banned = !r.Basic && this.bannedRoles.has(r.ID);
    });
    engine.roleSelection = this.roleSelection;
    engine.seedDNAOneShot();
    // Restore the saved local preferences; the game keeps its full in-memory deck.
    engine.save.bannedEvents = savedBannedEvents;
    engine.save.bannedRoles = savedBannedRoles;
    engine.save.roleSelection = savedRoleSelection;
    engine.persist();

    engine.initializeEventQueue();
    for (let i = 0; i < engine.players.length; i++) {
      engine.popNewActivePlayer();
      engine.rollEventForActivePlayer();
    }
    this.ready = new Set();
    this.startBriefing();
  }

  startBriefing() {
    this.phase = 'briefing';
    this.ready = new Set();
    this.publish();
  }

  startRoles() {
    this.phase = 'role';
    this.ready = new Set();
    this.publish();
  }

  // ---------- operations ----------
  startOps() {
    this.opIndex = 0;
    this.beginOp();
  }

  _skipOfflineOps() {
    while (this.opIndex < engine.playerOrder.length) {
      const rec = this.recordForEnginePlayer(engine.playerOrder[this.opIndex]);
      if (!rec || !rec.offline) break;
      this.opIndex++;
    }
  }

  beginOp() {
    this._skipOfflineOps();
    if (this.opIndex >= engine.playerOrder.length) {
      this.startDiscussion();
      return;
    }
    const who = engine.playerOrder[this.opIndex];
    engine.activePlayer = who;
    engine.currentEvent = who.getLastEvent();
    engine.targetPlayer = null;
    engine.targetPlayer2 = null;
    engine.state.eventUI = null;
    engine.state.picker = null;
    this.phase = 'opIntro';
    this.ready = new Set();
    this.publish();
  }

  startOpEvent() {
    const who = engine.playerOrder[this.opIndex];
    if (!who) return;
    engine.activePlayer = who;
    engine.currentEvent = who.getLastEvent();
    engine.targetPlayer = null;
    engine.targetPlayer2 = null;
    engine.open('event');
    if (engine.state.picker) engine.state.picker.picked = [];
    this.phase = 'opEvent';
    this.ready = new Set();
    this.publish();
  }

  onSubmitEvent(playerId, data) {
    if (this.phase !== 'opEvent') return;
    const activeId = this.idForEnginePlayer(engine.activePlayer);
    if (!activeId || activeId !== playerId) return;
    const pk = engine.state.picker;
    const ev = engine.currentEvent;
    if (!ev) return;
    if (pk) {
      const raw = Array.isArray(data?.picked) ? data.picked : [];
      const pickedIdx = [...new Set(raw)].filter(
        (i) => Number.isInteger(i) && i >= 0 && i < pk.list.length
      );
      if (pickedIdx.length < pk.minPicks || pickedIdx.length > pk.maxPicks) return;
      pk.picked = pickedIdx.map((i) => pk.list[i]);
    } else if (engine.state.eventUI) {
      const ui = engine.state.eventUI;
      if (ev.ID === 'Defect') {
        if (!ui.buttonsHidden) engine.selectDefectButton(data?.selected === 'stay' ? 'stay' : 'defect');
      } else if (ev.ID === 'ChooseVoteShield') {
        engine.selectVoteShieldButton(data?.selected === 'shield' ? 'shield' : 'vote');
      }
    }
    engine.finishEvent();
    const scr = engine.state.screen;
    if (scr === 'detectorResult' || scr === 'undercoverResult' || scr === 'infoForTwoResults' || scr === 'shareResult') {
      this.phase = 'opResult';
      this.ready = new Set();
      this.publish();
    } else {
      this.opIndex++;
      this.beginOp();
    }
  }

  onContinueResult(playerId) {
    if (this.phase !== 'opResult') return;
    const isShare = engine.state.screen === 'shareResult';
    const isInfoForTwo = engine.state.screen === 'infoForTwoResults';
    let allowed = false;
    if (isShare) {
      allowed = this.idForEnginePlayer(engine.targetPlayer) === playerId;
    } else if (isInfoForTwo) {
      allowed =
        this.idForEnginePlayer(engine.activePlayer) === playerId ||
        this.idForEnginePlayer(engine.targetPlayer) === playerId;
    } else {
      allowed = this.idForEnginePlayer(engine.activePlayer) === playerId;
    }
    if (!allowed) return;
    this.opIndex++;
    this.beginOp();
  }

  // ---------- discussion / voting ----------
  startDiscussion() {
    engine.activePlayer = null;
    engine.currentEvent = null;
    this.phase = 'discussion';
    this.ready = new Set();
    this.publish();
  }

  startVoting() {
    this.votesDone = 0;
    this.voteTotal = engine.players.length;
    engine.initializePlayerQueue();
    let flag = engine.popNewActivePlayer();
    while (flag && this.recordForEnginePlayer(engine.activePlayer)?.offline) {
      flag = engine.popNewActivePlayer();
    }
    if (!flag) {
      this.finishVoting();
      return;
    }
    this.setupVoteTurn();
  }

  setupVoteTurn() {
    engine.setupVoteScreen();
    if (engine.state.picker) engine.state.picker.picked = [];
    this.phase = 'voteTurn';
    this.ready = new Set();
    this.publish();
  }

  afterVoteAdvance() {
    if (engine.state.screen === 'voteResults') {
      this.finishVoting();
      return;
    }
    const next = this.recordForEnginePlayer(engine.activePlayer);
    if (next && next.offline) {
      // Disconnected player: cast a neutral automatic vote and move on.
      engine.setupVoteScreen();
      const pk = engine.state.picker;
      if (pk && !pk.defector && pk.list.length) pk.picked = [pk.list[0]];
      this.votesDone++;
      engine.finishVote();
      this.afterVoteAdvance();
      return;
    }
    this.setupVoteTurn();
  }

  onVote(playerId, data) {
    if (this.phase !== 'voteTurn') return;
    const activeId = this.idForEnginePlayer(engine.activePlayer);
    if (!activeId || activeId !== playerId) return;
    const pk = engine.state.picker;
    if (pk && !pk.defector) {
      const idx = data?.pick;
      if (!Number.isInteger(idx) || idx < 0 || idx >= pk.list.length) return;
      pk.picked = [pk.list[idx]];
    }
    this.votesDone++;
    engine.finishVote();
    this.afterVoteAdvance();
  }

  finishVoting() {
    const counts = new Map();
    for (const v of engine.votes) {
      const p = v.forPlayer;
      if (!p) continue;
      counts.set(p, (counts.get(p) || 0) + 1);
    }
    const order = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
    this.reveal = {
      ranking: order.map((p) => ({ name: p.playerName, score: counts.get(p) })),
      totalBallots: engine.votes.length,
    };
    engine.finishVoteReveal(); // kills top count (if any) and opens playerResult
    this.buildResult();
    this.phase = 'voteReveal';
    this.ready = new Set();
    this.publish();
  }

  buildResult() {
    const pr = engine.state.playerResult;
    if (!pr) {
      this.result = null;
      return;
    }
    let isRed = !!pr.isRed;
    const banners = [];
    if (pr.killed) {
      banners.push({ text: S.WorkedFor, kind: 'inbetween' });
      if (pr.activeStatusData.length > 0) {
        banners.push({ text: S.KilledStatusChange, kind: 'inbetween' });
        for (const st of pr.activeStatusData) {
          banners.push({ text: String(st.Name || st.ID).toUpperCase(), kind: 'status' });
          if (st.FlipFaction) isRed = !isRed;
        }
      }
    }
    this.result = {
      killed: pr.killed ? pr.killed.playerName : null,
      title: pr.title,
      isRed,
      banners,
      winnerKey: pr.winnerKey,
      others: pr.otherStatusData.map((o) => ({
        playerName: o.playerName,
        winCondition: o.winCondition,
        result: o.result,
        won: o.won,
      })),
    };
  }

  startPlayerResult() {
    this.phase = 'playerResult';
    this.ready = new Set();
    this.publish();
  }

  startEnd() {
    engine.open('end');
    const end = engine.state.end || { winners: [], losers: [] };
    const row = (p) => ({
      name: p.playerName,
      isBlue: p.playerFaction === 'Blue',
      statuses: p.StatusEffects.filter((t) => ICON_SET.has(t)),
    });
    this.endData = {
      winners: end.winners.map(row),
      losers: end.losers.map(row),
    };
    this.phase = 'end';
    this.ready = new Set();
    this.publish();
  }

  // ---------- per-player views ----------
  _baseView(playerId) {
    const me = this.recordById(playerId);
    const readyNames = this.connected()
      .filter((p) => this.ready.has(p.id))
      .map((p) => p.name);
    return {
      code: this.code,
      phase: this.phase,
      you: {
        id: playerId,
        name: me?.name || '',
        isHost: playerId === this.hostRecord()?.id,
      },
      players: this.players.map((p) => ({ id: p.id, name: p.name, offline: !!p.offline, peerId: p.peerId || '' })),
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
      youReady: this.ready.has(playerId),
      readyNames,
    };
  }

  _roleView(playerId) {
    const idx = this.players.findIndex((p) => p.id === playerId);
    const p = engine.players[idx];
    if (!p) return null;
    const role = engine.getPlayerRoleData(p);
    const isBlue = p.playerFaction === 'Blue';
    const redCount = engine.getRedCount();
    let others = [];
    let othersText = '';
    let extras = '';
    if (!isBlue) {
      others = engine.players
        .filter(
          (x) =>
            x !== p &&
            ((x.playerFaction === 'Red' && !x.hasStatusEffect('FakeBlue')) ||
              x.hasStatusEffect('FakeRed'))
        )
        .map((x) => x.playerName);
      othersText = redCount === 3 ? S.RoleScreenRedCount2 : S.RoleScreenRedCount1;
      if (others.length === 0) extras = S.RoleScreenEmpty;
      else if (others.length > redCount - 1) extras = S.RoleScreenMore;
      else if (others.length < redCount - 1) extras = S.RoleScreenFewer;
    }
    return {
      isBlue,
      roleName: role?.Name || '',
      special: role?.Special || '',
      instructions: role?.Instructions || '',
      others,
      othersText,
      extras,
      redCount,
      blueCount: engine.players.length - redCount,
    };
  }

  _opIntroView() {
    const ev = engine.currentEvent;
    if (!ev) return null;
    const hidden = !!ev.Hidden;
    return {
      title: hidden ? S.HiddenEventTitle : cleanEventName(ev.Name),
      iconId: hidden ? 'Hidden' : ev.ID,
      visibilityText: S.ProgressEvent,
      desc: engine.replacePlaceholders(hidden ? S.HiddenEventDescription : ev.Description),
    };
  }

  _activeEventView() {
    const ev = engine.currentEvent;
    const who = engine.activePlayer;
    const ui = engine.state.eventUI || {};
    const pk = engine.state.picker;
    const base = {
      active: true,
      activeName: who?.playerName || '',
      opNumber: this.opIndex + 1,
      totalOps: engine.playerOrder.length,
    };
    if (pk) {
      return {
        ...base,
        mode: 'pick',
        instructions: engine.replacePlaceholders(ev.Instructions),
        list: pk.list.map((p) => p.playerName),
        min: pk.minPicks,
        max: pk.maxPicks,
        progress: S.ProgressPick,
      };
    }
    switch (ev.ID) {
      case 'Defect': {
        const labels = { defect: 'Defect', stay: 'Stay the same' };
        return {
          ...base,
          mode: 'choice',
          instructions: engine.replacePlaceholders(ui.instructions || ''),
          labels,
          order: ui.selected === 'stay' ? ['stay', 'defect'] : ['defect', 'stay'],
          selected: ui.selected || null,
          buttonsHidden: !!ui.buttonsHidden,
          faction: who.playerFaction,
          progress: S.ProgressPick,
        };
      }
      case 'ChooseVoteShield':
        return {
          ...base,
          mode: 'choice',
          instructions: engine.replacePlaceholders(ev.Instructions),
          labels: { vote: 'Vote', shield: 'Shield' },
          order: ui.order || ['vote', 'shield'],
          selected: ui.selected || null,
          buttonsHidden: false,
          faction: null,
          progress: S.ProgressPick,
        };
      case 'OneRandom':
      case 'HiddenOneRandom':
        return {
          ...base,
          mode: 'emblem',
          instructions: engine.replacePlaceholders(ev.Instructions),
          faction: engine.targetPlayer ? engine.targetPlayer.checkFaction() : 'Blue',
          emblemSize: 520,
          tip: engine.replacePlaceholders(S.TipOneRandom),
          progress: S.Progress,
        };
      case 'Flip':
        return {
          ...base,
          mode: 'emblem',
          instructions: engine.replacePlaceholders(ui.instructions || ''),
          faction: who.playerFaction,
          emblemSize: 500,
          tip: '',
          progress: S.Progress,
        };
      case 'Strain':
        return {
          ...base,
          mode: 'emblem',
          instructions: engine.replacePlaceholders(ev.Instructions),
          faction: 'Red',
          emblemSize: 480,
          tip: S['TipScapegoat-2'],
          progress: S.Progress,
        };
      case 'Grudge':
      case 'Infatuation':
        return {
          ...base,
          mode: 'target',
          title: cleanEventName(ev.Name),
          instructions: engine.replacePlaceholders(ev.Instructions),
          targetInstruction: ui.targetInstruction || '',
          targetText: ui.targetText || '',
          tip: engine.replacePlaceholders(S[ev.ID === 'Grudge' ? 'TipGrudge' : 'TipInfatuation']),
          progress: S.Progress,
        };
      case 'OneOfTwo':
      case 'TwoFriends':
        return {
          ...base,
          mode: 'pair',
          instructions: engine.replacePlaceholders(ui.instructions || ev.Instructions),
          targetInstructions: ui.targetInstructions || S.TargetTwoFriends,
          targets: String(ui.targets || '').trim(),
          progress: S.Progress,
        };
      default:
        return {
          ...base,
          mode: 'text',
          instructions: engine.replacePlaceholders(ev.Instructions || ''),
          progress: S.Progress,
        };
    }
  }

  _activeResultView() {
    const st = engine.state;
    const ev = engine.currentEvent;
    const who = engine.activePlayer;
    const base = {
      active: true,
      activeName: who?.playerName || '',
      opNumber: this.opIndex + 1,
      totalOps: engine.playerOrder.length,
      title: cleanEventName(ev?.Name || ''),
    };
    if (st.screen === 'detectorResult') {
      const info = st.detectorResult || { text: '', isRed: false };
      return {
        ...base,
        layout: 'simple',
        text: info.text,
        faction: info.isRed ? 'Red' : 'Blue',
        hideSprite: false,
        progress: S.Progress,
      };
    }
    if (st.screen === 'undercoverResult') {
      const info = st.undercoverResult || { text: '', hideSprite: false, isRed: false };
      return {
        ...base,
        layout: 'simple',
        text: info.text,
        faction: info.isRed ? 'Red' : 'Blue',
        hideSprite: !!info.hideSprite,
        progress: S.Progress,
      };
    }
    const info = st.infoForTwo || {
      instructions: '',
      target: 'One of you',
      worksFor: 'works for:',
      isRed: true,
    };
    return {
      ...base,
      layout: 'infoForTwo',
      text: info.instructions,
      bigTarget: info.target,
      worksFor: info.worksFor,
      faction: info.isRed ? 'Red' : 'Blue',
      progress: 'Press to continue',
    };
  }

  _shareResultView() {
    const st = engine.state;
    const ev = engine.currentEvent;
    const who = engine.activePlayer;
    const sr = st.shareResult || {};
    const name = sr.name || who?.playerName || '';
    return {
      active: true,
      title: cleanEventName(ev?.Name || 'Confession'),
      layout: 'shareResult',
      aboveLogo: sr.aboveLogo || 'works for:',
      nameUpper: sr.nameUpper || name.toUpperCase(),
      faction: sr.faction || who?.checkFaction() || 'Blue',
      text: `${name} has confessed.`,
      progress: 'Press to continue',
    };
  }

  _history() {
    return engine.playerOrder.map((p, i) => {
      const ev = p.getLastEvent();
      const hidden = !!(ev && ev.Hidden);
      return {
        name: p.playerName,
        iconId: hidden ? 'Hidden' : ev?.ID || 'Hidden',
        label: `${i + 1}. ${hidden ? S.HiddenEventTitle : cleanEventName(ev?.Name || '')}`,
      };
    });
  }

  buildView(playerId) {
    const base = this._baseView(playerId);
    const opNumber = this.opIndex + 1;
    const totalOps = engine.playerOrder.length;
    switch (this.phase) {
      case 'lobby':
        return {
          ...base,
          canStart: this.players.length >= MIN_PLAYERS,
          startHint:
            this.players.length < MIN_PLAYERS
              ? `Need at least ${MIN_PLAYERS} players to start (${this.players.length} in room).`
              : this.players.length >= MAX_PLAYERS
                ? 'The room is full.'
                : 'Everyone is here. You can start the game.',
          roleSettings: {
            mode: this.roleSelection,
            roles: engine.roleData
              .filter((r) => !r.Basic)
              .map((r) => ({
                id: r.ID,
                name: r.Name,
                faction: r.Faction,
                description: r.Special || '',
                enabled: this.roleSelection !== 0 && this.bannedRoles.has(r.ID) === false,
                banned: this.bannedRoles.has(r.ID),
              })),
          },
          opSettings: {
            enabledCount: engine.eventData.filter((e) => !this.bannedEvents.has(e.ID)).length,
            totalCount: engine.eventData.length,
            presets: EVENT_SETS.filter((s) => s.IsPreset).map((p) => ({
              id: p.ID,
              name: p.Name,
              ids: p.All ? engine.eventData.map((e) => e.ID) : p.Events || [],
            })),
            events: engine.eventData.map((e) => ({
              id: e.ID,
              name: cleanEventName(e.Name),
              hidden: !!e.Hidden,
              enabled: !this.bannedEvents.has(e.ID),
              banned: this.bannedEvents.has(e.ID),
            })),
          },
        };
      case 'briefing':
        return {
          ...base,
          text: engine.replacePlaceholders(S.StartInfoText),
          redCount: engine.getRedCount(),
          blueCount: engine.players.length - engine.getRedCount(),
        };
      case 'role':
        return { ...base, role: this._roleView(playerId) };
      case 'opIntro': {
        const activeId = this.idForEnginePlayer(engine.playerOrder[this.opIndex]);
        return {
          ...base,
          opNumber,
          totalOps,
          activeName: engine.playerOrder[this.opIndex]?.playerName || '',
          youAreActive: activeId === playerId,
          intro: this._opIntroView(),
        };
      }
      case 'opEvent': {
        const activeId = this.idForEnginePlayer(engine.activePlayer);
        return {
          ...base,
          opNumber,
          totalOps,
          activeName: engine.activePlayer?.playerName || '',
          event: activeId === playerId ? this._activeEventView() : null,
        };
      }
      case 'opResult': {
        const activeId = this.idForEnginePlayer(engine.activePlayer);
        if (engine.state.screen === 'shareResult') {
          const targetId = this.idForEnginePlayer(engine.targetPlayer);
          return {
            ...base,
            opNumber,
            totalOps,
            activeName: engine.activePlayer?.playerName || '',
            share: true,
            result: targetId === playerId ? this._shareResultView() : null,
          };
        }
        if (engine.state.screen === 'infoForTwoResults') {
          const targetId = this.idForEnginePlayer(engine.targetPlayer);
          return {
            ...base,
            opNumber,
            totalOps,
            activeName: engine.activePlayer?.playerName || '',
            result:
              activeId === playerId || targetId === playerId
                ? this._activeResultView()
                : null,
          };
        }
        return {
          ...base,
          opNumber,
          totalOps,
          activeName: engine.activePlayer?.playerName || '',
          result: activeId === playerId ? this._activeResultView() : null,
        };
      }
      case 'discussion':
        return {
          ...base,
          infoText: S.VoteInfoText,
          history: this._history(),
        };
      case 'voteTurn': {
        const activeId = this.idForEnginePlayer(engine.activePlayer);
        const youVote = activeId === playerId;
        const pk = engine.state.picker;
        return {
          ...base,
          activeName: engine.activePlayer?.playerName || '',
          youVote,
          voteNumber: Math.min(this.votesDone + 1, this.voteTotal),
          voteTotal: this.voteTotal,
          voteText: S.VoteScreenText,
          defectorText: S.DefectorVoteText,
          defector: !!(pk && pk.defector),
          list: youVote && pk ? pk.list.map((p) => p.playerName) : [],
        };
      }
      case 'voteReveal':
        return { ...base, reveal: this.reveal };
      case 'playerResult':
        return { ...base, result: this.result };
      case 'end':
        return {
          ...base,
          winners: this.endData?.winners || [],
          losers: this.endData?.losers || [],
        };
      default:
        return base;
    }
  }
}
