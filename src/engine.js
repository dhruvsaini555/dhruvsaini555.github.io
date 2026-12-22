import strings from './data/strings.json';
import eventConfig from './data/EventConfig.json';
import statusConfig from './data/StatusConfig.json';
import roleConfigData from './data/RoleConfig.json';
import eventSetConfig from './data/EventSetConfig.json';
import roleSetConfig from './data/RoleSetConfig.json';
import teamConfig from './data/TeamConfig.json';

export const S = strings;
export const EVENTS_ALL = eventConfig;
export const STATUSES = statusConfig;
export const ROLES_ALL = roleConfigData;
export const EVENT_SETS = eventSetConfig;
export const ROLE_SETS = roleSetConfig;
export const STATUS_ICON_IDS = [
  'Airlock', 'BlueDefector', 'Brig', 'Cured', 'Dead', 'FakeBlue', 'FakeRed', 'Grudge',
  'GrudgeTarget', 'Infatuation', 'InfatuationTarget', 'Infected', 'Injection', 'Loyal',
  'LoyalBlue', 'LoyalRed', 'LyingBlue', 'LyingRed', 'Power', 'RedDefector', 'Strain', 'Swap',
  'SwapTarget', 'Undercover',
];
export const MAX_PLAYERS = 9;
export const MIN_PLAYERS = 5;
export const EVENT_DESC_TIME = 60;
export const WAIT_TIME = 10;
export const VOTE_START_TIME = 120;
export const VOTE_GUARD_TIME = 30;
export const VOTE_TIME = 60;
export const EVENT_TIME = 60;

export const eventById = (id) => EVENTS_ALL.find((e) => e.ID === id);
export const statusById = (id) => STATUSES.find((s) => s.ID === id);
export const roleById = (id) => ROLES_ALL.find((r) => r.ID === id);

const STORAGE_KEY = 'tripleAgent.clone.save.v1';

export function capitalize(s) {
  if (!s) return '';
  const lower = s.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function randInt(a, b) {
  return a + Math.floor(Math.random() * (b - a));
}

function shuffle(arr) {
  const list = [...arr];
  for (let i = 0; i < list.length; i++) {
    const j = randInt(i, list.length);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const DEFAULT_SAVE = {
  lastPlayerList: [],
  bannedEvents: [],
  bannedRoles: [],
  roleSelection: 0,
  stats: { overviewSeen: false, gamesPlayed: 0, gamesStarted: 0, timesLaunched: 0 },
};

function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      stats: { ...DEFAULT_SAVE.stats, ...(parsed.stats || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

let G = null; // active engine, used by Player win conditions

export class Player {
  constructor(name) {
    this.playerName = capitalize(name);
    this.initialFaction = 'None';
    this.faction = 'None';
    this.apparentFaction = 'None';
    this.protectedVotes = 0;
    this.winConditions = [];
    this.overrideWinCondition = null;
    this.statusEffectTags = [];
    this.statusTargets = {};
    this.eventList = [];
  }
  init() {
    this.winConditions = [];
    this.overrideWinCondition = null;
    this.statusEffectTags = [];
    this.statusTargets = {};
    this.eventList = [];
    this.protectedVotes = 0;
    this.apparentFaction = 'None';
    this.setFaction('None');
  }
  get playerFaction() {
    return this.faction;
  }
  get playerInitialFaction() {
    return this.initialFaction;
  }
  get StatusEffects() {
    return [...this.statusEffectTags];
  }
  setFaction(newFaction) {
    if (
      this.faction !== 'None' &&
      (this.hasStatusEffect('Loyal') || this.hasStatusEffect('Ambassador') || newFaction === this.faction)
    ) {
      return false;
    }
    if (this.faction === 'None') this.initialFaction = newFaction;
    this.faction = newFaction;
    return true;
  }
  setApparentFaction(f) {
    this.apparentFaction = f;
  }
  checkFaction() {
    return this.apparentFaction === 'None' ? this.faction : this.apparentFaction;
  }
  checkInitialFaction() {
    return this.apparentFaction !== 'None' ? this.apparentFaction : this.initialFaction;
  }
  addWinCondition(fn) {
    this.winConditions.push(fn);
  }
  setOverrideWinCondition(fn) {
    this.overrideWinCondition = fn;
  }
  hasWon() {
    if (this.overrideWinCondition) return this.overrideWinCondition(this);
    let ok = true;
    for (const wc of this.winConditions) ok = ok && wc(this);
    if (this.faction === 'Blue') return ok && G.blueWinCondition();
    return ok && G.redWinCondition();
  }
  addStatusEffect(tag) {
    this.statusEffectTags.push(tag);
  }
  addStatusTarget(tag, target) {
    this.statusTargets[tag] = target;
  }
  getStatusTarget(tag) {
    return this.statusTargets[tag] || null;
  }
  hasStatusEffect(tag) {
    return this.statusEffectTags.includes(tag);
  }
  canGetEvent(ev) {
    for (const e of this.eventList) {
      if (ev.ID === e.ID || ((ev.Category || 0) !== 0 && (ev.Category || 0) === (e.Category || 0))) return false;
    }
    return true;
  }
  giveEvent(ev) {
    this.eventList.push(ev);
  }
  getLastEvent() {
    return this.eventList.length ? this.eventList[this.eventList.length - 1] : null;
  }
  protectFromVote() {
    this.protectedVotes++;
  }
}

class GameEngine {
  constructor() {
    G = this;
    this.save = loadSave();
    this.save.stats.timesLaunched = (this.save.stats.timesLaunched || 0) + 1;
    this.eventData = EVENTS_ALL.map((e) => ({ ...e, Banned: this.save.bannedEvents.includes(e.ID) }));
    this.roleData = ROLES_ALL.map((r) => ({ ...r, Banned: this.save.bannedRoles.includes(r.ID) }));
    this.statusData = STATUSES;
    this.baseTeamScore = teamConfig.BaseScore;
    this.redCount = {};
    for (let i = MIN_PLAYERS; i <= MAX_PLAYERS; i++) {
      this.redCount[i] = teamConfig[String(i)] ?? Math.round(i * this.baseTeamScore);
    }
    this.roleSelection = this.save.roleSelection || 0; // 0 Off, 1 Balanced, 2 Custom
    this.players = this.save.lastPlayerList.map((n) => new Player(n));
    this.listeners = new Set();
    this._timer = null;
    this._locked = false;
    this.manual = false; // online host: no automatic timers
    this.eventDeck = [];
    this.events = [];
    this.playerOrder = [];
    this.playerQueue = [];
    this.forced = [];
    this.silenced = [];
    this.votes = [];
    this.votingPower = new Map();
    this.playerRoles = new Map();
    this.playerRoleIds = new Map();
    this.activePlayer = null;
    this.targetPlayer = null;
    this.targetPlayer2 = null;
    this.voteKilledPlayer = null;
    this.currentEvent = null;
    this.playerCount = 6;
    this.registerEntries = [''];
    this.deadline = 0;
    this.screenLimit = 0;
    this.canContinueVoteResults = true;
    this.playerResultReady = false;
    this.state = {
      screen: 'title',
      nonce: 0,
      errorText: '',
      picker: null,
      eventUI: null,
      infoForTwo: null,
      detectorResult: null,
      undercoverResult: null,
      playerResult: null,
      end: null,
    };
    this.persist();
  }

  // ---------- store plumbing ----------
  subscribe = (cb) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  notify() {
    this.listeners.forEach((cb) => cb());
  }
  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.save));
    } catch {
      /* ignore */
    }
  }

  // ---------- static helpers ----------
  getString(key) {
    return S[key] ?? '';
  }

  getRedCount() {
    return this.redCount[this.players.length] || 0;
  }

  replacePlaceholders(text, generic = false) {
    if (text == null) return '';
    const parts = String(text).split('$');
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p === 'PLAYER' || p === 'player') {
        if (generic || !this.activePlayer) {
          parts[i] = this.getString(p === 'PLAYER' ? 'EventDescriptionPlayerUpper' : 'EventDescriptionPlayerLower');
        } else parts[i] = this.activePlayer.playerName;
      } else if (p === 'TARGET' || p === 'target') {
        if (generic || !this.targetPlayer) {
          parts[i] = this.getString(p === 'TARGET' ? 'EventDescriptionTargetUpper' : 'EventDescriptionTargetLower');
        } else parts[i] = this.targetPlayer.playerName;
      } else if (p === 'TARGET2') {
        if (generic || !this.targetPlayer2) parts[i] = this.getString('Target2You');
        else parts[i] = this.targetPlayer2.playerName;
      } else if (p === 'NUMOFRED') {
        parts[i] = String(this.getRedCount());
      } else if (p === 'NUMOFPLAYERS') {
        parts[i] = String(this.players.length);
      }
    }
    return parts.join('');
  }

  getRandomizedPlayerList() {
    return shuffle(this.players);
  }

  get playersList() {
    return [...this.players];
  }

  // ---------- win conditions ----------
  blueWinCondition() {
    const k = this.voteKilledPlayer;
    return (
      (k !== null && k.playerFaction !== 'Blue' && !k.hasStatusEffect('Strain')) ||
      (k === null && this.getInfectedCount() === 0)
    );
  }
  redWinCondition() {
    const k = this.voteKilledPlayer;
    return k === null || (k.playerFaction === 'Blue' && !k.hasStatusEffect('Strain'));
  }
  getInfectedCount() {
    return this.players.filter((p) => p.playerFaction === 'Red').length;
  }
  getApparentFactionCount(f) {
    return this.players.filter((p) => p.checkFaction() === f).length;
  }
  getApparentInitialTeamCount(f) {
    return this.players.filter((p) => p.checkInitialFaction() === f).length;
  }
  getFactionCount(f) {
    return this.players.filter((p) => p.playerFaction === f).length;
  }
  getWinningFaction() {
    if (this.blueWinCondition()) return 'Blue';
    if (this.redWinCondition()) return 'Red';
    return 'None';
  }

  // ---------- events config ----------
  getEnabledEventCount() {
    return this.eventData.filter((e) => !e.Banned).length;
  }
  toggleEventBanned(id) {
    const e = this.eventData.find((x) => x.ID === id);
    if (!e) return;
    e.Banned = !e.Banned;
    this.persist();
    this.notify();
  }
  applyPreset(presetId) {
    const preset = EVENT_SETS.find((s) => s.ID === presetId);
    if (!preset) return;
    const set = preset.All ? this.eventData.map((e) => e.ID) : (preset.Events || []);
    this.eventData.forEach((e) => {
      e.Banned = !set.includes(e.ID);
    });
    this.persist();
    this.notify();
  }

  // ---------- roles config ----------
  get roleSelectionMode() {
    return this.roleSelection;
  }
  setRoleSelection(n) {
    this.roleSelection = n;
    this.save.roleSelection = n;
    this.persist();
    this.notify();
  }
  toggleRoleBanned(id) {
    const r = this.roleData.find((x) => x.ID === id);
    if (!r) return;
    r.Banned = !r.Banned;
    this.save.bannedRoles = this.roleData.filter((x) => x.Banned).map((x) => x.ID);
    this.persist();
    this.notify();
  }
  isRoleEnabled(role) {
    return (
      role &&
      ((this.roleSelection === 2 && !role.Banned) || this.roleSelection === 1)
    );
  }
  getEnabledApi() {
    return { Pack01: true, Free: true };
  }

  // ---------- registration ----------
  initRegister() {
    const names = this.players.map((p) => p.playerName);
    this.registerEntries = [...names];
    if (this.registerEntries.length < MAX_PLAYERS) this.registerEntries.push('');
    if (this.registerEntries.length === 0) this.registerEntries = [''];
    this.state.errorText = '';
  }
  setRegisterEntry(index, raw) {
    const clean = String(raw).replace(/ /g, '').trim();
    this.registerEntries[index] = clean;
    if (
      clean.length > 0 &&
      index === this.registerEntries.length - 1 &&
      this.registerEntries.length < MAX_PLAYERS
    ) {
      this.registerEntries.push('');
    }
    this.state.errorText = '';
    this.notify();
  }
  removeRegisterEntry(index) {
    if (index < 0 || index >= this.registerEntries.length) return;
    this.registerEntries.splice(index, 1);
    while (
      this.registerEntries.length > 1 &&
      this.registerEntries[this.registerEntries.length - 1] === '' &&
      this.registerEntries[this.registerEntries.length - 2] === ''
    ) {
      this.registerEntries.pop();
    }
    if (this.registerEntries.length === 0) this.registerEntries = [''];
    if (
      this.registerEntries.length < MAX_PLAYERS &&
      this.registerEntries[this.registerEntries.length - 1] !== ''
    ) {
      this.registerEntries.push('');
    }
    this.state.errorText = '';
    this.notify();
  }
  blurRegisterEntry(index) {
    if (this.registerEntries[index] === '' && index !== this.registerEntries.length - 1) {
      this.removeRegisterEntry(index);
    }
  }
  validateRegistration() {
    const names = this.registerEntries.filter((n) => n.length > 0);
    const seen = new Set();
    for (const n of names) {
      const k = n.toLowerCase();
      if (seen.has(k)) return { ok: false, error: this.getString('DuplicateNameErrorMessage') };
      seen.add(k);
    }
    if (names.length < MIN_PLAYERS) {
      return { ok: false, error: this.getString('MinPlayersErrorMessage') };
    }
    if (names.length > this.getEnabledEventCount()) {
      return { ok: false, error: this.getString('NotEnoughEventsErrorMessage') };
    }
    return { ok: true, names };
  }

  // ---------- seeding ----------
  seedDNAOneShot() {
    for (const p of this.players) p.init();
    this.silenced = [];
    this.activePlayer = null;
    this.targetPlayer = null;
    this.targetPlayer2 = null;
    this.voteKilledPlayer = null;
    this.votingPower = new Map();
    for (const p of this.players) this.votingPower.set(p, 1);
    const num = this.redCount[this.players.length];
    const n = this.players.length;
    const teams = [];
    for (let k = 0; k < n; k++) teams.push(k < num ? 'Red' : 'Blue');
    for (let l = 0; l < teams.length; l++) {
      const j = randInt(l, teams.length);
      [teams[l], teams[j]] = [teams[j], teams[l]];
    }
    let balance = this.baseTeamScore - num / n;

    let basicBlue = null;
    let basicRed = null;
    const blueRoles = [];
    const redRoles = [];
    const customBlue = [];
    const customRed = [];
    for (const role of this.roleData) {
      if (role.Basic) {
        if (role.Faction === 'Blue') basicBlue = role;
        else basicRed = role;
      } else if (role.Faction === 'Blue') {
        blueRoles.push(role);
        if (this.roleSelection === 2 && !role.Banned) customBlue.push(role);
      } else {
        redRoles.push(role);
        if (this.roleSelection === 2 && !role.Banned) customRed.push(role);
      }
    }
    const sigma = 0.2;
    const denom = 2 * sigma * sigma;
    const norm = Math.sqrt(denom * Math.PI);
    const shuffledCustomBlue = shuffle(customBlue);
    const shuffledCustomRed = shuffle(customRed);
    const randomPlayers = this.getRandomizedPlayerList();
    this.playerRoles = new Map();
    this.playerRoleIds = new Map();
    for (let i = 0; i < n; i++) {
      const team = teams[i];
      const basic = team === 'Blue' ? basicBlue : basicRed;
      const p = randomPlayers[i];
      if (team === 'Blue' && shuffledCustomBlue.length > 0) {
        this.assignRole(p, shuffledCustomBlue.shift(), basic);
      } else if (team === 'Red' && shuffledCustomRed.length > 0) {
        this.assignRole(p, shuffledCustomRed.shift(), basic);
      } else if (this.roleSelection === 1) {
        const list = team === 'Blue' ? blueRoles : redRoles;
        let total = 1;
        const cards = [{ role: basic, weight: 1 }];
        for (const r of list) {
          const score = Number(r.Score) || 0;
          const w = Math.exp(-Math.pow(-score - balance, 2) / denom) / norm;
          cards.push({ role: r, weight: w });
          total += w;
        }
        let roll = Math.random() * total;
        for (let k = 0; k < cards.length; k++) {
          if (roll <= cards[k].weight || k === cards.length - 1) {
            this.assignRole(p, cards[k].role, basic);
            balance += Number(cards[k].role.Score) || 0;
            break;
          }
          roll -= cards[k].weight;
        }
      } else {
        this.assignRole(p, basic, basic);
      }
    }
    this.forced = [];
    this.events = [];
    this.playerOrder = [];
    this.eventDeck = this.eventData.filter((e) => !e.Banned);
    this.votes = [];

    this.save.lastPlayerList = this.players.map((p) => p.playerName);
    this.save.bannedEvents = this.eventData.filter((e) => e.Banned).map((e) => e.ID);
    this.save.bannedRoles = this.roleData.filter((r) => r.Banned).map((r) => r.ID);
    this.save.roleSelection = this.roleSelection;
    this.save.stats.gamesStarted = (this.save.stats.gamesStarted || 0) + 1;
    this.persist();
  }

  assignRole(player, roleData, basicRole = null) {
    player.setFaction(roleData.Faction === 'Blue' ? 'Blue' : 'Red');
    switch (roleData.ID) {
      case 'LyingRed':
        player.addStatusEffect('LyingRed');
        player.setApparentFaction('Blue');
        break;
      case 'LyingBlue':
        player.addStatusEffect('LyingBlue');
        player.setApparentFaction('Red');
        break;
      case 'LoyalBlue':
      case 'LoyalRed':
        player.addStatusEffect('Loyal');
        break;
      case 'FakeBlue':
        player.addStatusEffect('FakeBlue');
        break;
      case 'FakeRed':
        player.addStatusEffect('FakeRed');
        break;
      default:
        break;
    }
    let role = roleData;
    if (!('Instructions' in roleData) && basicRole) {
      role = { ...roleData, Instructions: basicRole.Instructions };
    }
    this.playerRoles.set(player, role);
    this.playerRoleIds.set(player, role.ID);
  }

  getPlayerRoleData(player) {
    return this.playerRoles.get(player) || null;
  }

  // ---------- event queue / rolls ----------
  initializeEventQueue() {
    this.playerQueue = [];
    const rounds = 1;
    for (let i = 0; i < rounds; i++) this.playerQueue.push(...this.getRandomizedPlayerList());
  }
  initializePlayerQueue() {
    this.playerQueue = this.getRandomizedPlayerList();
  }
  popPlayerQueue() {
    if (!this.playerQueue || this.playerQueue.length === 0) return null;
    return this.playerQueue.shift();
  }
  popNewActivePlayer() {
    this.activePlayer = this.popPlayerQueue();
    return this.activePlayer !== null;
  }
  playersLeftInQueue() {
    return this.playerQueue.length;
  }

  rollEventForActivePlayer() {
    if (this.forced.length > 0) {
      this.forced.shift();
      return;
    }
    let list = shuffle(this.eventDeck);
    const hiddenCount = this.events.filter((e) => e.Hidden).length;
    if (hiddenCount >= Math.floor(0.33 * this.players.length)) {
      list = [
        ...list.filter((e) => !e.Hidden),
        ...list.filter((e) => e.Hidden),
      ];
    }
    let chosen = null;
    for (const ev of list) {
      if (
        !this.events.some((e) => e.ID === ev.ID) &&
        this.activePlayer.canGetEvent(ev) &&
        this.players.length >= (ev.MinPlayers || 0) &&
        this.events.length >= (ev.MinEventOrder || 0) &&
        !ev.Banned
      ) {
        chosen = ev;
        break;
      }
    }
    if (!chosen) {
      // When the enabled deck has fewer operations than players, repeat
      // operations instead of leaving players without a turn.
      for (const ev of list) {
        if (
          !ev.Banned &&
          this.players.length >= (ev.MinPlayers || 0) &&
          this.events.length >= (ev.MinEventOrder || 0)
        ) {
          chosen = ev;
          break;
        }
      }
      if (!chosen) return;
    }
    this.activePlayer.giveEvent(chosen);
    this.events.push(chosen);
    this.playerOrder.push(this.activePlayer);
  }

  // ---------- voting helpers ----------
  addVotingPower(player, delta) {
    if (this.votingPower.has(player)) this.votingPower.set(player, this.votingPower.get(player) + delta);
  }
  getPlayerVotingPower(player) {
    return this.votingPower.has(player) ? this.votingPower.get(player) : 1;
  }
  voteForPlayer(player, fromPlayer) {
    this.votes.push({ forPlayer: player, fromPlayer });
  }
  playerIsSilenced(player) {
    return this.silenced.includes(player);
  }
  playerCanVote(player) {
    return !this.playerIsSilenced(player);
  }
  activePlayerCanVote() {
    return this.playerCanVote(this.activePlayer);
  }
  killPlayer(player) {
    this.voteKilledPlayer = player;
    player.addStatusEffect('Dead');
  }

  // ---------- timers ----------
  clearTimer() {
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    this.deadline = 0;
    this.screenLimit = 0;
  }
  startTimer(seconds) {
    this.clearTimer();
    if (this.manual) return;
    this.screenLimit = seconds;
    this.deadline = Date.now() + seconds * 1000;
    const screen = this.state.screen;
    this._timer = setTimeout(() => {
      if (this.state.screen === screen) this.continue();
    }, seconds * 1000 + 30);
  }
  startWaiting(seconds) {
    this.clearTimer();
    if (this.manual) return;
    this.waitingDeadline = Date.now() + seconds * 1000;
    this._timer = setTimeout(() => {
      if (this.state.screen === 'waiting') this.continue();
    }, seconds * 1000);
  }
  getTimeRemaining() {
    if (this.state.screen === 'waiting') return this.deadline ? -1 : Math.max(0, (this.waitingDeadline - Date.now()) / 1000);
    if (!this.deadline) return -1;
    return Math.max(0, (this.deadline - Date.now()) / 1000);
  }

  // ---------- picker ----------
  makePicker({ excludeActive = true, minPicks = 1, maxPicks = 0, forcePicks = true } = {}) {
    const max = maxPicks < minPicks ? minPicks : maxPicks;
    const list = this.getRandomizedPlayerList().filter((p) => !(excludeActive && p === this.activePlayer));
    const picked = [];
    const pick = (p) => {
      if (picked.includes(p)) {
        picked.splice(picked.indexOf(p), 1);
        return;
      }
      if (picked.length >= max) picked.shift();
      picked.push(p);
    };
    if (forcePicks) {
      for (const p of list) {
        if (list.indexOf(p) + 1 <= minPicks) pick(p);
      }
    }
    return { list, picked, minPicks, maxPicks: max, allowDeselect: false };
  }
  togglePick(player) {
    const pk = this.state.picker;
    if (!pk) return;
    if (pk.picked.includes(player)) {
      if (pk.allowDeselect) pk.picked = pk.picked.filter((p) => p !== player);
    } else {
      if (pk.picked.length >= pk.maxPicks) pk.picked.shift();
      pk.picked.push(player);
    }
    this.notify();
  }
  picksMade() {
    const pk = this.state.picker;
    if (!pk) return true;
    return pk.picked.length >= pk.minPicks && pk.picked.length <= pk.maxPicks;
  }

  // ---------- screen opening ----------
  open(screen) {
    this.clearTimer();
    this.waitingDeadline = 0;
    this.playerResultReady = false;
    this.state.picker = null;
    this.state.eventUI = null;
    this.state.infoForTwo = null;
    this.state.detectorResult = null;
    this.state.undercoverResult = null;
    this.state.errorText = '';
    this.state.screen = screen;
    this.state.nonce++;
    this.handleOpen(screen);
    this.notify();
  }

  handleOpen(screen) {
    switch (screen) {
      case 'register':
        this.initRegister();
        break;
      case 'roleGuard':
      case 'voteGuard':
        // heading is the active player's name
        break;
      case 'eventStart':
        this.initializeEventQueue();
        break;
      case 'eventDescription': {
        this.popNewActivePlayer();
        this.rollEventForActivePlayer();
        this.currentEvent = this.activePlayer.getLastEvent();
        this.startTimer(EVENT_DESC_TIME);
        break;
      }
      case 'event':
        this.setupEventScreen();
        break;
      case 'detectorResult':
        this.setupDetectorResult();
        break;
      case 'undercoverResult':
        this.setupUndercoverResult();
        break;
      case 'infoForTwoResults':
        this.setupInfoForTwoResults();
        break;
      case 'shareResult':
        this.setupShareResult();
        break;
      case 'waiting':
        if (this.playersLeftInQueue() === 0) {
          this.open('voteStart');
          return;
        }
        this.startWaiting(WAIT_TIME);
        break;
      case 'voteStart':
        this.initializePlayerQueue();
        for (
          let flag = this.popNewActivePlayer();
          flag && !this.activePlayerCanVote();
          flag = this.popNewActivePlayer()
        ) {}
        this.startTimer(VOTE_START_TIME);
        break;
      case 'voteGuard':
        this.startTimer(VOTE_GUARD_TIME);
        break;
      case 'vote':
        this.setupVoteScreen();
        break;
      case 'voteResults':
        this.canContinueVoteResults = true;
        this.prepareVoteResults();
        break;
      case 'playerResult':
        this.preparePlayerResult();
        break;
      case 'end':
        this.prepareEnd();
        break;
      default:
        break;
    }
  }

  // ---------- starting game ----------
  startGame(names) {
    this.players = names.map((n) => new Player(n));
    this.players.forEach((p) => (p.engine = this));
    this.seedDNAOneShot();
    this.initializePlayerQueue();
    this.popNewActivePlayer();
    this.open('briefing');
  }

  // ---------- event screen setup ----------
  setupEventScreen() {
    const ev = this.activePlayer.getLastEvent();
    this.currentEvent = ev;
    this.targetPlayer2 = null;
    const id = ev.ID;
    let hasTimer = true;
    switch (id) {
      case 'Swap':
        this.state.picker = this.makePicker({ excludeActive: true, minPicks: 1, maxPicks: 1 });
        break;
      case 'Detector':
        this.state.picker = this.makePicker({ excludeActive: true, minPicks: 2, maxPicks: 2 });
        break;
      case 'Undercover':
      case 'InfoForTwo':
        this.state.picker = this.makePicker({ excludeActive: true, minPicks: 1, maxPicks: 1 });
        break;
      case 'OneOfTwo': {
        const evUI = { instructions: '', targets: '', targetInstructions: 'One is VIRUS. One is not:' };
        if (this.getApparentFactionCount('Blue') === 0 || this.getApparentFactionCount('Red') === 0) {
          evUI.instructions = ev.AllSameTeam;
          evUI.targets = ev.AllSameTeamTarget;
          this.state.eventUI = evUI;
        } else {
          const rp = this.getRandomizedPlayerList();
          for (const p of rp) if (p !== this.activePlayer) this.targetPlayer = p;
          for (const p of rp) {
            if (
              p !== this.activePlayer &&
              p !== this.targetPlayer &&
              p.checkFaction() !== this.targetPlayer.checkFaction()
            ) {
              this.targetPlayer2 = p;
            }
          }
          if (!this.targetPlayer2) evUI.instructions = ev.RememberText;
          else evUI.instructions = ev.Instructions;
          evUI.targets = this.replacePlaceholders(' $TARGET$ &\n $TARGET2$ ');
          evUI.targetInstructions = this.getString('TargetOneOfTwo');
          this.state.eventUI = evUI;
        }
        break;
      }
      case 'TwoFriends': {
        const rp = this.getRandomizedPlayerList();
        const n = this.players.length;
        const evUI = { instructions: ev.Instructions, targets: '', targetInstructions: this.getString('TargetTwoFriends') };
        if (n < 4) {
          this.targetPlayer = this.activePlayer;
        } else {
          for (const p of rp) {
            if (
              p !== this.activePlayer &&
              this.getApparentInitialTeamCount(p.checkInitialFaction()) > 1
            ) {
              this.targetPlayer = p;
              break;
            }
          }
          if (!this.targetPlayer) this.targetPlayer = rp.find((p) => p !== this.activePlayer) || this.activePlayer;
        }
        for (const p of rp) {
          if (
            p !== this.activePlayer &&
            p !== this.targetPlayer &&
            p.checkInitialFaction() === this.targetPlayer.checkInitialFaction()
          ) {
            this.targetPlayer2 = p;
          }
        }
        if (n < 4) evUI.instructions = ev.AltInstructions;
        evUI.targets = this.replacePlaceholders(' $TARGET$ &\n $TARGET2$ ');
        this.state.eventUI = evUI;
        break;
      }
      case 'HiddenOneRandom':
      case 'OneRandom': {
        const rp = this.getRandomizedPlayerList();
        let index = 0;
        for (let i = 0; i < rp.length; i++) if (rp[i] !== this.activePlayer) index = i;
        this.targetPlayer = rp[index];
        break;
      }
      case 'Grudge': {
        const ps = this.players;
        let num = Math.floor(Math.random() * (ps.length - 1));
        while (ps[num] === this.activePlayer || ps[num].hasStatusEffect('Ambassador')) {
          num = (num + 1) % ps.length;
        }
        const target = ps[num];
        this.activePlayer.setOverrideWinCondition(
          () => this.voteKilledPlayer !== null && this.voteKilledPlayer === target
        );
        this.targetPlayer = target;
        this.activePlayer.addStatusEffect('Grudge');
        this.targetPlayer.addStatusEffect('GrudgeTarget');
        this.activePlayer.addStatusTarget('Grudge', target);
        this.state.eventUI = {
          targetInstruction: this.replacePlaceholders(ev.TargetText),
          targetText: this.targetPlayer.playerName.toUpperCase(),
        };
        break;
      }
      case 'Infatuation': {
        const ps = this.players;
        let num = Math.floor(Math.random() * (ps.length - 1));
        while (ps[num] === this.activePlayer) num = (num + 1) % ps.length;
        const target = ps[num];
        this.activePlayer.setOverrideWinCondition(() => target.hasWon());
        this.targetPlayer = target;
        this.state.eventUI = {
          targetInstruction: this.replacePlaceholders(ev.TargetText),
          targetText: this.targetPlayer.playerName.toUpperCase(),
        };
        this.activePlayer.addStatusEffect('Infatuation');
        this.targetPlayer.addStatusEffect('InfatuationTarget');
        this.activePlayer.addStatusTarget('Infatuation', target);
        break;
      }
      case 'Strain':
        this.activePlayer.setOverrideWinCondition(
          (player) => this.voteKilledPlayer !== null && this.voteKilledPlayer === player
        );
        this.activePlayer.addStatusEffect('Strain');
        break;
      case 'Flip': {
        let instructions;
        if (this.activePlayer.playerFaction === 'Blue') {
          if (this.activePlayer.setFaction('Red')) {
            this.activePlayer.addStatusEffect('Infected');
            instructions = ev.RedMessage;
          } else instructions = ev.LoyalMessage;
        } else if (this.activePlayer.setFaction('Blue')) {
          this.activePlayer.addStatusEffect('Cured');
          instructions = ev.BlueMessage;
        } else instructions = ev.LoyalMessage;
        this.state.eventUI = { instructions };
        break;
      }
      case 'Defect': {
        const loyal = this.activePlayer.hasStatusEffect('Loyal');
        let instructions;
        if (loyal) instructions = ev.InstructionsLoyalist;
        else if (this.activePlayer.playerFaction === 'Red') instructions = ev.InstructionsRED;
        else instructions = ev.InstructionsBLUE;
        const initialDefect = Math.random() > 0.5;
        this.state.eventUI = {
          instructions,
          buttonsHidden: loyal,
          selected: loyal ? null : initialDefect ? 'defect' : 'stay',
        };
        break;
      }
      case 'ChooseVoteShield': {
        const shieldFirst = !(Math.random() > 0.5);
        const selected = Math.random() > 0.5 ? 'vote' : 'shield';
        this.state.eventUI = {
          instructions: this.replacePlaceholders(ev.Instructions),
          order: shieldFirst ? ['shield', 'vote'] : ['vote', 'shield'],
          selected,
        };
        break;
      }
      case 'Share': {
        this.state.picker = this.makePicker({ excludeActive: true, minPicks: 1, maxPicks: 1 });
        this.state.eventUI = {
          instructions: this.replacePlaceholders(ev.Instructions),
          aboveLogo: this.replacePlaceholders(ev.AboveLogoText),
          nameUpper: this.activePlayer.playerName.toUpperCase(),
        };
        break;
      }
      default:
        break;
    }
    if (id === 'ChooseVoteShield') hasTimer = false;
    if (hasTimer) this.startTimer(EVENT_TIME);
  }

  setupDetectorResult() {
    const ev = this.currentEvent;
    const txt = this.targetPlayer.checkFaction() === 'Blue' ? ev.ResultsMI6 : ev.ResultsKGB;
    this.state.detectorResult = {
      text: this.replacePlaceholders(txt),
      isRed: this.targetPlayer.checkFaction() === 'Red',
    };
  }

  setupUndercoverResult() {
    const ev = this.currentEvent;
    const t = this.targetPlayer;
    let text;
    let hideSprite = false;
    if (t.playerFaction !== t.checkFaction()) {
      text = ev.ResultsLying;
      hideSprite = true;
    } else if (t.playerFaction === 'Blue') {
      text = ev.ResultsMI6;
    } else {
      text = ev.ResultsKGB;
    }
    this.state.undercoverResult = {
      text: this.replacePlaceholders(text),
      hideSprite,
      isRed: t.checkFaction() === 'Red',
    };
  }

  setupInfoForTwoResults() {
    const ev = this.currentEvent;
    const same = this.targetPlayer.checkFaction() === this.activePlayer.checkFaction();
    this.state.infoForTwo = {
      instructions: this.replacePlaceholders(ev.ExtraInstructions),
      target: same ? ev.both : ev.oneRed,
      worksFor: same ? ev.work : ev.works,
      isRed: same ? this.activePlayer.checkFaction() !== 'Blue' : true,
    };
  }

  setupShareResult() {
    const ev = this.currentEvent;
    this.state.shareResult = {
      aboveLogo: this.replacePlaceholders(ev.AboveLogoText),
      name: this.activePlayer.playerName,
      nameUpper: this.activePlayer.playerName.toUpperCase(),
      faction: this.activePlayer.checkFaction(),
    };
  }

  // ---------- event completion ----------
  finishEvent() {
    const ev = this.currentEvent;
    const active = this.activePlayer;
    const id = ev.ID;
    const pk = this.state.picker;
    const picked = pk ? [...pk.picked] : [];
    switch (id) {
      case 'Swap': {
        const p = picked[0];
        if (p && !active.hasStatusEffect('Loyal') && !p.hasStatusEffect('Loyal')) {
          if (active.playerFaction !== p.playerFaction) {
            active.addStatusEffect('Swap');
            p.addStatusEffect('SwapTarget');
          }
          const f = p.playerFaction;
          p.setFaction(active.playerFaction);
          active.setFaction(f);
        }
        this.open('waiting');
        break;
      }
      case 'Detector': {
        if (picked.length > 1) {
          this.targetPlayer = picked[0];
          if (picked[1].checkFaction() === 'Red') this.targetPlayer = picked[1];
        }
        this.open('detectorResult');
        break;
      }
      case 'Undercover': {
        const p = picked[0];
        if (p) {
          this.targetPlayer = p;
          if (
            p.playerFaction === 'Red' &&
            p.checkFaction() === 'Red' &&
            active.playerFaction !== 'Red'
          ) {
            active.setFaction('Red');
            active.addStatusEffect('Undercover');
          }
        }
        this.open('undercoverResult');
        break;
      }
      case 'InfoForTwo': {
        const p = picked[0];
        if (p) this.targetPlayer = p;
        this.open('infoForTwoResults');
        break;
      }
      case 'Share': {
        const p = picked[0];
        if (p) this.targetPlayer = p;
        this.open('shareResult');
        break;
      }
      case 'ChooseVoteShield': {
        if (this.state.eventUI.selected === 'shield') active.protectFromVote();
        else this.voteForPlayer(active, null);
        this.open('waiting');
        break;
      }
      case 'Defect': {
        if (this.state.eventUI.selected === 'defect') {
          if (active.playerFaction === 'Red') {
            active.addStatusEffect('RedDefector');
            active.setFaction('Blue');
            active.addWinCondition(
              (player) =>
                this.votes.every(
                  (vote) =>
                    vote.forPlayer !== player ||
                    !vote.fromPlayer ||
                    vote.fromPlayer.playerFaction !== 'Red'
                )
            );
          } else {
            active.addStatusEffect('BlueDefector');
            active.setFaction('Red');
          }
        }
        this.open('waiting');
        break;
      }
      default:
        this.open('waiting');
    }
  }

  // ---------- vote ----------
  setupVoteScreen() {
    const defector = this.activePlayer.hasStatusEffect('BlueDefector');
    if (defector) {
      this.state.picker = this.makePicker({ excludeActive: true, minPicks: 0, maxPicks: 0, forcePicks: false });
      this.state.picker.defector = true;
    } else {
      this.state.picker = this.makePicker({ excludeActive: true, minPicks: 1, maxPicks: 1 });
    }
    this.startTimer(VOTE_TIME);
  }

  finishVote() {
    const pk = this.state.picker;
    if (!pk || !this.picksMade()) return;
    if (!pk.defector) {
      const picked = pk.picked[0];
      const power = this.getPlayerVotingPower(this.activePlayer);
      for (let i = 0; i < power; i++) {
        if (picked.protectedVotes > 0) picked.protectedVotes--;
        else this.voteForPlayer(picked, this.activePlayer);
      }
    }
    let flag = this.popNewActivePlayer();
    while (flag && !this.activePlayerCanVote()) flag = this.popNewActivePlayer();
    if (!flag) this.open('voteResults');
    else this.open('voteGuard');
  }

  prepareVoteResults() {
    const counts = new Map();
    const order = [];
    let ballots = this.votes.map((v) => v.forPlayer);
    for (const p of ballots) {
      if (counts.has(p)) counts.set(p, counts.get(p) + 1);
      else {
        counts.set(p, 1);
        order.push(p);
      }
    }
    let fastVotes = 0;
    if (order.length <= 1) fastVotes = Math.floor(ballots.length * 0.5);
    else {
      order.sort((a, b) => counts.get(b) - counts.get(a));
      const n1 = counts.get(order[0]);
      const n2 = counts.get(order[1]);
      fastVotes = Math.max(0, Math.min(n1, n1 - Math.floor(((n1 + n2) * 0.5))));
    }
    this.state.voteReveal = { ballots, counts, fastVotes };
  }

  finishVoteReveal() {
    const order = [];
    const counts = new Map();
    for (const v of this.votes) {
      const p = v.forPlayer;
      if (counts.has(p)) counts.set(p, counts.get(p) + 1);
      else {
        counts.set(p, 1);
        order.push(p);
      }
    }
    order.sort((a, b) => counts.get(b) - counts.get(a));
    let killed = null;
    if (order.length === 1 || (order.length > 1 && counts.get(order[0]) !== counts.get(order[1]))) {
      killed = order[0];
      this.killPlayer(killed);
    }
    this.open('playerResult');
  }

  // ---------- results ----------
  preparePlayerResult() {
    const killed = this.voteKilledPlayer;
    this.activePlayer = killed || this.activePlayer;
    this.targetPlayer = null;
    const activeStatusData = [];
    const otherStatusData = [];
    for (const player of this.players) {
      for (const tag of player.StatusEffects) {
        const status = this.statusData.find((s) => s.ID === tag);
        if (!status) continue;
        if (player === killed && 'FlipFaction' in status) activeStatusData.push(status);
        else if ('WinCondition' in status) otherStatusData.push({ player, status });
      }
    }
    this.state.playerResult = {
      killed,
      title: killed ? killed.playerName : this.getString('NoPlayerKilled'),
      isRed: killed ? killed.playerInitialFaction === 'Red' : false,
      activeStatusData,
      otherStatusData: otherStatusData.map(({ player, status }) => {
        this.targetPlayer = player.getStatusTarget(status.ID);
        return {
          playerName: player.playerName.toUpperCase(),
          winCondition: this.replacePlaceholders(status.WinCondition),
          result: player.hasWon() ? this.getString('PlayerWon') : this.getString('PlayerLost'),
          won: player.hasWon(),
        };
      }),
      winnerKey: killed === null || killed.playerFaction !== 'Red' ? 'RedWins' : 'BlueWins',
    };
    this.targetPlayer = null;
  }

  setPlayerResultReady(v) {
    this.playerResultReady = v;
    this.notify();
  }

  prepareEnd() {
    const winners = [];
    const losers = [];
    for (const p of this.players) {
      if (p.hasWon()) winners.push(p);
      else losers.push(p);
    }
    this.save.stats.gamesPlayed = (this.save.stats.gamesPlayed || 0) + 1;
    this.persist();
    this.state.end = { winners, losers };
  }

  // ---------- continue dispatch ----------
  continue() {
    if (this._locked) return;
    const screen = this.state.screen;
    this._locked = true;
    setTimeout(() => {
      this._locked = false;
    }, 350);
    switch (screen) {
      case 'title':
        this.open('register');
        break;
      case 'register': {
        const res = this.validateRegistration();
        if (!res.ok) {
          this.state.errorText = res.error;
          this.notify();
          return;
        }
        this.startGame(res.names);
        break;
      }
      case 'briefing':
        this.open('roleGuard');
        break;
      case 'roleGuard':
        this.open('role');
        break;
      case 'role':
        if (this.popNewActivePlayer()) this.open('roleGuard');
        else this.open('eventStart');
        break;
      case 'eventStart':
        this.open('eventDescription');
        break;
      case 'eventDescription':
        this.open('event');
        break;
      case 'event':
        if (!this.picksMade()) return;
        this.finishEvent();
        break;
      case 'detectorResult':
      case 'undercoverResult':
      case 'infoForTwoResults':
      case 'shareResult':
        this.open('waiting');
        break;
      case 'waiting':
        if (this.playersLeftInQueue() === 0) this.open('voteStart');
        else this.open('eventDescription');
        break;
      case 'voteStart':
        this.open('voteGuard');
        break;
      case 'voteGuard':
        this.open('vote');
        break;
      case 'vote':
        if (!this.picksMade()) return;
        this.finishVote();
        break;
      case 'voteResults':
        if (this.canContinueVoteResults) {
          this.canContinueVoteResults = false;
          this.notify();
        }
        break;
      case 'playerResult':
        if (!this.playerResultReady) return;
        this.open('end');
        break;
      case 'end':
        this.open('register');
        break;
      default:
        break;
    }
  }

  // ---------- view helpers ----------
  fingerEnabled() {
    const s = this.state.screen;
    switch (s) {
      case 'title':
      case 'register':
      case 'briefing':
      case 'roleGuard':
      case 'role':
      case 'eventStart':
      case 'eventDescription':
      case 'detectorResult':
      case 'undercoverResult':
      case 'infoForTwoResults':
      case 'shareResult':
      case 'voteGuard':
        return true;
      case 'voteResults':
        return this.canContinueVoteResults;
      case 'event':
      case 'vote':
        return this.picksMade();
      case 'playerResult':
        return this.playerResultReady;
      default:
        return false;
    }
  }

  getScreenTimerInfo() {
    const s = this.state.screen;
    const has = ['eventDescription', 'event', 'voteStart', 'voteGuard', 'vote'].includes(s);
    if (!has || !this.deadline) return null;
    return { remaining: Math.max(0, (this.deadline - Date.now()) / 1000), limit: this.screenLimit };
  }

  selectDefectButton(which) {
    if (!this.state.eventUI || this.state.eventUI.buttonsHidden) return;
    this.state.eventUI.selected = which;
    this.notify();
  }
  selectVoteShieldButton(which) {
    if (!this.state.eventUI) return;
    this.state.eventUI.selected = which;
    this.notify();
  }

  markOverviewSeen() {
    if (!this.save.stats.overviewSeen) {
      this.save.stats.overviewSeen = true;
      this.persist();
    }
  }
}

export const engine = new GameEngine();
export { shuffle };
