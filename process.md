# Triple Agent Web — Process and Architecture

This file explains how the project is built, how the parts fit together, and what each file does.

---

## 1. Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Build tool | Vite 6 | Fast dev server, simple production build. Uses `base: './'` so files work at any URL path. |
| UI library | React 18 (plain JSX) | The game is a set of screens driven by one state object. |
| State | Custom engine + `useState` | No Redux or router. The engine holds the game state and notifies React when it changes. |
| Styling | Plain CSS (7 files) | Pixel-accurate clone of the original portrait layout. |
| Online play | PeerJS 1.5.5 (WebRTC data channels) | Free, serverless, peer-to-peer rooms. |
| Audio | HTML `Audio` + Web Audio unlock | Short sound effects on taps, banners, and stamps. |
| Storage | Browser `localStorage` | Saves banned events/roles, role mode, last player list, and stats. |
| Assets | Local files in `public/` | No external image, font, or audio requests at runtime. Paths use `import.meta.env.BASE_URL` or relative URLs. |
| Hosting | GitHub Pages + GitHub Actions | The live site is https://dhruvsaini555.github.io/. |

There is no backend, no database, and no login.

---

## 2. High-level architecture

```
main.jsx
  └─ App.jsx                         app shell and mode switch
       ├─ mode "landing" ─ LandingScreen (online.jsx)   PLAY ONLINE / PLAY LOCALLY
       ├─ mode "local"   ─ local game screens            unchanged pass-and-play flow
       │                     └─ engine.js (singleton GameEngine)
       └─ mode "online"  ─ OnlineApp (online.jsx)
                             ├─ OnlineHost (onlineHost.js)  runs the same engine on the host
                             └─ PeerJS data channels         private views to each player
```

### Two ways to run the same rules

- **Local mode** uses `engine` directly. Players take turns on one device, and the engine's own timers (60 s operations, 120 s discussion, etc.) move screens forward automatically.
- **Online mode** sets `engine.manual = true` on the host. Automatic timers are off. `OnlineHost` drives the engine step by step and sends a private "view" object to every player. Guests never run the engine logic; they only render the view they receive.

Because both modes share `engine.js`, both use the same roles, events, win conditions, and strings.

---

## 3. File structure

```
webapp/
├── index.html                 App entry page, favicon, meta tags.
├── package.json               Scripts and dependencies (react, react-dom, peerjs).
├── vite.config.js             Dev server on 127.0.0.1:5173, preview on 127.0.0.1:4173.
├── README.md                  Game overview, how to play, how to run, hosting steps.
├── process.md                 This file.
├── .github/workflows/
│   └── deploy.yml             Builds the app and deploys dist/ to GitHub Pages on every push to main.
├── public/
│   ├── assets/
│   │   ├── events/            24 images: one per operation plus hidden/extra art.
│   │   ├── status/            24 white status icons (Dead, Infected, Loyal, ...).
│   │   ├── ui/                59 UI images: team emblems, fingerprint, clock, tabs, logos.
│   │   └── logos/             3 agency logos (blue, red, together).
│   ├── audio/                 21 sound effects.
│   └── fonts/                 Header font, body font, and supporting font.
└── src/
    ├── main.jsx               Mounts React and imports the global stylesheet.
    ├── App.jsx                Landing / local / online switch, sizing, and desktop side panel.
    ├── engine.js              Game rules engine, data helpers, timers, save data.
    ├── onlineHost.js          Host-side controller for online games (phases and views).
    ├── online.jsx             Landing page, online home, lobby, all online views, PeerJS transport.
    ├── screens.jsx            Local screens: title, register, briefing, role guard, role, operations intro/description/waiting, picker buttons.
    ├── events.jsx             Local operation screens and result screens, local vote picker.
    ├── results.jsx            Local discussion, accusation guard, vote results, player result, end screen.
    ├── menus.jsx              Operations, Roles, Icon reference, Rules, Overview drawers.
    ├── ui.jsx                 Shared UI: Block, Heading, ProgressBanner, tags, HoldFinger, ScreenTimer, asset helpers.
    ├── audio.js               Sound effects map and unlock logic.
    ├── styles.css             Imports the CSS files in order.
    ├── settings.jsx           Shared Game Settings panel for online lobby and local register.
    └── css/
        ├── base.css           Reset, colors, stage scaling, shared blocks, headings, fingerprint dock, timers.
        ├── screens.css        Title, register, briefing, role, event start, description, waiting screens.
        ├── events.css         Operation cards, pickers, emblems, target/pair/share/choice layouts, results.
        ├── results.css        Discussion, vote guard, results reveal, player result, end screen.
        ├── menus.css          Mobile drawers and side panels.
        ├── desktop.css        Two-column laptop layout: stage + side panel, side tabs.
        ├── online.css         Landing page and all online screens (portrait stage + phone layout).
        ├── settings.css       Shared Game Settings panel (roles/operations) for online and local.
        └── web.css            Wide-screen browser layout for the landing page and online screens.
```

Line counts (approximate): `engine.js` 1.36k, `onlineHost.js` 0.83k, `online.jsx` 1.56k, `screens.jsx` 0.38k, `events.jsx` 0.35k, `results.jsx` 0.55k, `menus.jsx` 0.52k, `ui.jsx` 0.22k, `settings.jsx` 0.32k, CSS about 4.9k lines in total.

---

## 4. The game engine (`src/engine.js`)

`engine.js` exports `engine` (one shared `GameEngine` instance), the `Player` class, `S` (strings), and the JSON data arrays.

### Main state

- `players` — `Player` objects with name, faction, apparent faction, win conditions, status tags, status targets, protected votes, and assigned events.
- `save` — persisted preferences and stats in `localStorage`.
- `eventData`, `roleData` — copies of the JSON config with the `Banned` flag applied.
- `state` — current screen name, animation nonce, picker, event UI data, result data, end data.
- `playerOrder`, `playerQueue`, `events`, `votes`, `votingPower`, `playerRoles` — runtime game state.
- `manual` — when true, `startTimer()` and `startWaiting()` do not schedule timeouts. The online host sets this.

### Important methods

- `seedDNAOneShot()` — resets players, assigns factions (red count from `TeamConfig`), assigns roles according to role mode (Off / Balanced / Custom), resets votes and decks, and saves stats.
- `initializeEventQueue()`, `popNewActivePlayer()`, `rollEventForActivePlayer()` — build the order of operations and give each player one valid event.
- `open(screen)` — the screen state machine. Clears timers and transient data, then calls `handleOpen(screen)` to prepare that screen.
- `setupEventScreen()` — prepares per-operation data: pickers, target players, event UI (choice buttons, share card, pair text, tips, etc.), and applies immediate effects (for example, Flip changes faction right away).
- `finishEvent()` — applies the event outcome (swap factions, inspect, protect vote, defect, and so on) and opens `waiting` or a result screen.
- `setupVoteScreen()`, `finishVote()`, `finishVoteReveal()` — pick a target or pass as defector, count votes with voting power and shields, find the top player (tie means nobody), kill them, and open the reveal/result screens.
- `preparePlayerResult()`, `prepareEnd()` — compute status banners, faction flips, winner key, and the final winners and losers.
- `continue()` — local mode only: advances when the fingerprint button is held.

### Data files

All content lives in `src/data/*.json`. Add or edit an operation in `EventConfig.json` and its text in `strings.json`. No code change is needed unless you add a new kind of interaction.

---

## 5. Local mode UI

- The design canvas is **1080 × 1920**. `App.jsx` scales the whole stage to fit the window.
- On wide screens (width ≥ 960 px and aspect ratio ≥ 1.25) the stage sits on the left and the menu **side panel** sits on the right.
- On phones the stage fills the screen; menus open as drawers from the pull tabs.
- `HoldFinger` (in `ui.jsx`) is the fingerprint button: hold for 1.6 s to call `engine.continue()`.
- `ScreenTimer` shows the last seconds of a timed screen.
- Screen changes trigger a short whoosh sound. All sounds go through `audio.js`.

Local flow: `title → register → briefing → roleGuard → role → roleGuard → ... → eventStart → eventDescription → event → (result) → waiting → ... → voteStart → voteGuard → vote → ... → voteResults → playerResult → end → register`.

---

## 6. Online mode

### 6.1 Roles in a room

- **Host** — first player. Runs `OnlineHost` and the engine. Also plays as a normal player.
- **Guests** — connect to the host through PeerJS. They send actions and render the views they receive.

### 6.2 Connection and room codes

- A room code is 4 characters from an alphabet without confusing letters (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
- The host's PeerJS id is `trplagt-v1-` + the lowercase code, so a code maps to exactly one room.
- If the public server says the id is taken, the host retries with a new code (up to 5 times).
- Guests open a reliable PeerJS data connection to that id and send `{ t: "join", name }`.
- The host checks the name (not empty, not taken, room not full) and either sends a private view or `{ t: "reject", error }`.
- By default PeerJS uses its free public cloud server. Add `?peerserver=host:port` to the URL to use a local PeerJS server for tests.
- ICE servers: `loadIceServers()` in `src/online.jsx` always adds Google and Cloudflare STUN plus the shared PeerJS relay. If `VITE_TURN_USERNAME` and `VITE_TURN_PASSWORD` (build env) are set, it adds the Metered TURN servers (`standard.relay.metered.ca` by default, 80/443, UDP/TCP/TLS) with those credentials. If `VITE_TURN_API_KEY` (build env) or `?turnkey=` (URL) is set, it fetches Metered TURN credentials from `https://<app>.metered.live/api/v1/turn/credentials` and adds them. TURN is needed when players are on different networks and direct connections fail. The result is cached for the page lifetime.

### 6.3 Messages

Host → guest:

| Message | Meaning |
| --- | --- |
| `{ t: "ping" }` | Heartbeat, sent every 2 s. |
| `{ t: "view", view }` | Full screen data for this player. |
| `{ t: "reject", error }` | Join refused (full room, duplicate name, game started). |

Guest → host:

| Message | Meaning |
| --- | --- |
| `{ t: "join", name }` | Join request. |
| `{ t: "pong" }` | Heartbeat reply. |
| `{ t: "action", action, data }` | Player action (see below). |

Actions: `ready`, `submitEvent`, `continueResult`, `vote`, host-only `start` and `playAgain`, and host-only lobby settings `setRoleMode`, `toggleRole`, `setAllRoles`, `toggleEvent`, `eventPreset`.

### 6.4 Phases in `OnlineHost`

| Phase | What happens | Who sees detail |
| --- | --- | --- |
| `lobby` | Show room code and players. Host can start at 5 players (max 9). | Everyone |
| `briefing` | Public mission briefing with team counts. | Everyone |
| `role` | Each player sees only their own role, special rule, mission, and known teammates. | Private |
| `opIntro` | Public operation name, image, visibility banner, and description. All players press ready. | Everyone |
| `opEvent` | The active player presses their operation on their device. Others see a waiting screen. | Active only |
| `opResult` | Only Detector, Undercover, and Info For Two have a result screen. | Active only |
| `discussion` | Public discussion text and the list of operations played so far. All press ready. | Everyone |
| `voteTurn` | Voters take turns in random order. Each voter sees the same candidate list and confirms in secret. A blue defector passes without voting. | Voter only |
| `voteReveal` | Ranked list of accusation counts for the group. All press ready. | Everyone |
| `playerResult` | Banners, faction emblem, winner banner, and other win-condition results. All press ready. | Everyone |
| `end` | Winners and losers lists. Host can press Play Again. | Everyone |

Order of operations is decided at start with `initializeEventQueue()`. For each player the host pops them from the queue and rolls their event, so `engine.playerOrder` holds the play order.

### 6.5 Private views

`OnlineHost.buildView(playerId)` returns a plain object with:

- shared fields: `code`, `phase`, `you` (id, name, isHost), `players`, `youReady`, `readyNames`;
- phase fields: for example `event` only for the active player, `role` only for that player, `result` only for the active player or the public result;
- lobby fields: `canStart`, `startHint`, `settings`, `settingsNeeded`.

`broadcast()` in `online.jsx` sets the host's own view from `buildView("host")` and sends `{ t: "view", view: buildView(pid) }` to every connected guest. After any host-only lobby setting action the host re-broadcasts the lobby view so guests see the updated summary.

### 6.6 Game settings

The online lobby host can open a **Game Settings** panel that shares the same roles and operations controls as the local register menus:

- Roles: **Off**, **Balanced**, or **Custom**. In Custom, each special role has a keep/remove toggle. Basic agents are always in play.
- Operations: an operations preset (Beginner Game, Full Game, No Swaps, No Hidden Agendas) or per-operation on/off toggles.
- The host sees `(kept)` role counts and `X of Y` operations in the panel footer, with a warning if enabled operations are fewer than the player count.
- Guests receive a read-only summary in the lobby, and **can't open or change the panel**.
- The **START** button is disabled if the room is under 5 players **or** enabled operations are fewer than the player count, with a lobby hint explaining why.
- When the host starts, `OnlineHost` applies the chosen settings to the engine, seeds the game, rolls events, and then restores the host's saved local preferences so online play does not overwrite them.
- Online games start with Balanced roles and all operations enabled when the host has not chosen otherwise.

Local plays use the same **Game Settings** button on the register screen; the choices persist in `localStorage` and apply the same way through `engine`.

### 6.7 Timers, disconnects, and heartbeats

- `engine.manual = true` turns off engine timers on the host.
- Host sends `ping` every 2 s and tracks the last message time of each guest. If a guest is silent for more than 7 s, the host closes that connection and marks the player offline.
  - In a ready phase, offline players are not counted.
  - If the offline player is the active operation player, the host skips to the next operation.
  - If the offline player is the current voter, the host casts a neutral vote for the first candidate (or passes for a defector) and moves on.
- Guests run a watchdog. If no message arrives from the host for more than 7 s, they return to the online home screen with "The connection to the host was lost."
- Names cannot be reused in the same room. Names are trimmed and capitalised.

### 6.8 Online client structure (`src/online.jsx`)

- `LandingScreen` — logo, two big buttons, and a short note.
- `OnlineApp` — owns the PeerJS peer, host object, connection maps, timers, and all transport logic. Renders `OnlineHome` or `RoomView`.
- `OnlineHome` — name input, Create a Room, room code input, Join Room, error box, Back to start.
- `RoomView` — picks the screen for the current phase and adds the top bar (room code and player name).
- Screens: `LobbyView`, `BriefingView`, `RoleView`, `OpIntroView`, `OpEventView` (built by `ActiveEvent`, handles pick, choice, share, emblem, target, pair, and text modes), `OpResultView`, `DiscussionView`, `VoteTurnView`, `VoteRevealView`, `PlayerResultView`, `EndView`.
- `ReadyBar` — shows "x of y ready" and the READY button (or a waiting indicator).

---

## 7. Styling

- The visual language uses cream paper blocks with hard offset shadows, dark brown banners, slightly rotated cards, and bold condensed header type.
- `base.css` defines colors (`--orange`, `--cream`, `--brown`, `--ink`, `--shadow`) and the 1080 × 1920 stage with its paper texture.
- Local screens reuse the exact positions of the original layout.
- Online screens use flow layout inside a scroll area (`.o-scroll`) and a fixed bottom bar (`.o-bottom`), with shared classes like `.screen-heading`, `.block`, `.team-card`, `.role-emblem`, `.pr-*` for the player result, and `.end-*` for the end screen.
- **Wide browser windows** (width ≥ 960 and aspect ratio ≥ 1.25): the landing page and online mode render inside `.web-shell` instead of the scaled 1080 × 1920 stage. `web.css` overrides: a two-column landing page, fluid online card widths, smaller desktop typography, a scrollable player-result body, and the Game Settings panel in compact desktop form. Phones and narrow windows keep the stage layout untouched.
- Local mode on wide screens still uses the stage plus the side panel (`desktop.css`).
- `settings.css` is shared by the online lobby panel and the local register overlay; it has one set of stage-sized rules and a `.web-shell` block that adapts size and layout.

---

## 8. Development workflow

```bash
npm install
npm run dev       # http://127.0.0.1:5173  (landing page first)
npm run build     # outputs dist/
npm run preview   # http://127.0.0.1:4173
```

To test online play without the public server:

1. Install a PeerJS server (for example `npm i peer` in a temp folder).
2. Start it on port 9000.
3. Open the app with `?peerserver=127.0.0.1:9000`.

### Deployment (GitHub Pages)

- `.github/workflows/deploy.yml` runs on every push to `main`:
  1. **Build job**: checkout, Node 22, `npm ci`, `npm run build`, upload `dist/` as the Pages artifact.
  2. **Deploy job**: deploy the artifact with `actions/deploy-pages` to the `github-pages` environment.
- Repository **Settings → Pages → Source** must be set to **GitHub Actions** (the API field is `build_type: workflow`).
- The site is a user site because the repository is named `dhruvsaini555.github.io`, so the URL is `https://dhruvsaini555.github.io/`.
- `vite.config.js` sets `base: './'`. Built files use relative paths (`./assets/...`, `../fonts/...`), and runtime asset helpers (`src/ui.jsx`, `src/audio.js`) read `import.meta.env.BASE_URL`. This keeps the app portable between the root URL and a project subpath.
- Online rooms do not use the GitHub server. GitHub Pages only serves the static page files; players still connect peer-to-peer through the free PeerJS cloud server.

### Things checked during development

- Full 5-player online game with 5 separate browser contexts: lobby → briefing → role → 5 operations → discussion → 5 votes → reveal → player result → end → Play Again (tested at 1366 × 768 desktop and 390 × 844 phone sizes).
- Landing and online home checked at 1920 × 1080, 1366 × 768, 1280 × 650, 1024 × 768, 390 × 844, and 844 × 390; no element left the viewport and nothing was clipped.
- Wrong room code and duplicate name error messages.
- Player leaving during briefing, during their own operation, and during their vote.
- Host leaving mid-game (guests get the lost-connection message).
- Public PeerJS cloud: create room and join.
- Desktop (1366 × 768) landing, local entry with side panel, and phone (390 × 844) landing.
- `npm run build` passes.
- Game settings tested on both local and online: host opens the panel, picks Custom, toggles special roles, picks operation presets, toggles individual operations, verifies the live guest summary and the START disabled state, starts the game, and verifies the resulting roles, event deck, and restored local preferences.

---

## 9. Known limits and possible next steps

- A guest who is marked offline stays in the end screen as a normal player but is removed on Play Again.
- Strict NAT networks may need a TURN relay for direct connections.
- Online mode has no chat or reconnect-to-room feature; if a guest leaves, they join again with a new name.

---

## 10. How this app was rebuilt from the APK

See [APK_TO_WEB.md](./APK_TO_WEB.md) for the full rebuild record: APK decoding, C# decompilation, Unity data and layout extraction, asset export, web build, online and voice additions, GitHub Pages setup, and lessons learned.
