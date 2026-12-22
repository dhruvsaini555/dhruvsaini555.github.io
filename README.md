# Triple Agent — Web Edition

Triple Agent is a social deduction party game for **5 to 9 players**.
You can now play it in two ways:

- **Play Online** — each player uses their own device from anywhere.
- **Play Locally** — pass one device around the group.

This is a web clone of the game, built with Vite and React. It runs fully in the browser and needs no account, no server, and no payment.

**Play online at:** https://dhruvsaini555.github.io/

---

## The game in one minute

You are a group of secret agents. Most of you work for **The Service** (the blue team). A few of you are double agents working for **VIRUS** (the red team).

1. **Briefing** — everyone learns how many VIRUS agents are in the group.
2. **Roles** — each player secretly reads their role and their mission.
3. **Operations** — each player gets one secret operation (for example, inspect a player, swap teams, choose a vote shield, or take on a new win condition). Read its public description out loud. Then do the secret part alone.
4. **Discussion** — the group talks for a short time and shares suspicions.
5. **Accusation** — everyone secretly votes for the agent they suspect the most.
6. **Results** — the agent with the most votes is imprisoned.
   - If they were a VIRUS agent, **The Service wins**.
   - If they were on The Service side, **VIRUS wins**.
   - If the vote is tied, nobody is imprisoned, and VIRUS wins.
   - Some operations can change a player's team or win condition, so the result can surprise you.
7. **End screen** — shows the winners and the losers for every player.

The game has 15 operations, 8 roles, and 23 status icons. The Operations, Roles, Icons, and Rules menus explain all of them.

---

## Play from the web

The app starts on a landing page with two buttons:

- **PLAY ONLINE**
- **PLAY LOCALLY**

On a computer browser (wide window), the landing page and all online screens use the full window with a wide two-column layout. On a phone, they keep the portrait game-board layout, which fits the phone screen.

### Play online (different devices, different places)

1. Every player opens the page.
2. **One player is the host.** The host enters a name and presses **CREATE A ROOM**.
3. The host gets a 4-character room code (for example `K7Q2`).
4. The other players enter their name, enter the room code, and press **JOIN ROOM**.
5. The room needs at least 5 players and holds up to 9.
6. The host presses **START GAME**.

During the game:
- Each player sees only their own private screens on their own device.
- When a screen says **READY**, press it when you are done.
- Public texts (briefing, operation descriptions, discussion, results) are shown on every device, so each player can read them at their own pace.
- Secret parts (roles, operations, results, votes) are shown only on the device of the player who acts.
- On the **End** screen, the host can press **PLAY AGAIN** to return to the room with the same players.

Good to know:
- The **host must keep the page open**. The host's device runs the game. If the host leaves, the room closes.
- If a guest loses connection, the host notices after about 7 seconds. The game skips that player's turns and casts a neutral automatic vote for them.
- If the host leaves, guests see "The connection to the host was lost."

### Play locally (one device)

1. On the landing page press **PLAY LOCALLY**.
2. The classic pass-and-play game starts. Hold the fingerprint button to continue.
3. Register 5–9 agent names.
4. Pass the device to the player whose name is shown. Each player holds the fingerprint button again when they are done.
5. Menus (Operations, Roles, Icons, Rules, How to play) can be opened with the pull tabs or the side panel.

On a laptop or desktop screen, the game shows the portrait game board on the left and a side panel with the menus on the right. On a phone it fills the screen.

---

## Is it really free?

Yes. Online play uses **WebRTC** (direct device-to-device connections) through the free public **PeerJS** server, which only helps players find each other at the start. There are no accounts and no paid hosting.

Limits to know about:
- The host's device must stay online for the whole game.
- Players connect directly to each other, so they can see each other's IP addresses.
- Some networks (for example, mobile data or strict office Wi-Fi) block direct connections. For those networks the app can use a relay server (TURN). Add a free Metered Open Relay API key to turn on the relay. See **Turn on cross-network relay** below.

### Turn on cross-network relay

Players on different Wi-Fi networks often need a relay server to connect. This app supports a Metered TURN relay in two ways.

**Option A: TURN login (username and password).** In the Metered dashboard, open **TURN Server → Credentials → Create Credential**. Copy the username and password.

```bash
cd webapp
printf 'VITE_TURN_USERNAME=username\nVITE_TURN_PASSWORD=password\n' > .env.production
npm run build
```

The relay host defaults to `standard.relay.metered.ca` (the free plan). Set `VITE_TURN_HOST` to change it.

**Option B: credential API key.** Copy the key with **Get credential → Show API Key**. Then:

```bash
cd webapp
printf 'VITE_TURN_API_KEY=your-key-here\n' > .env.production
npm run build
```

Or test without a build: open the page with `?turnkey=your-key-here` in the URL.

For the GitHub Pages deploy, add the same values as repository secrets (`VITE_TURN_USERNAME`, `VITE_TURN_PASSWORD`, or `VITE_TURN_API_KEY`) under Settings → Secrets and variables → Actions. The workflow passes them to the build. `.env.production` is ignored by git.

When TURN is set, the app uses it for all room connections and voice chat. The browser can see the TURN login in the page source, so do not publish a paid key. If no TURN is set or the fetch fails, the app falls back to STUN only.

---

## Run the project

You need Node.js 18 or newer.

```bash
npm install
npm run dev       # open http://127.0.0.1:5173
npm run build     # production build in dist/
npm run preview   # serve the production build on http://127.0.0.1:4173
```

### Test with your own PeerJS server (optional)

For development and testing, you can point the app to your own PeerJS server:

```
http://127.0.0.1:5173/?peerserver=127.0.0.1:9000
```

Without this setting, the app uses the free public PeerJS cloud server.

---

## Hosting on GitHub Pages

The game is published with GitHub Pages from the `main` branch.
The workflow in `.github/workflows/deploy.yml` runs `npm ci` and `npm run build` on every push, then deploys `dist/` to Pages.

To publish from a fork:
1. Push the project to a GitHub repository.
2. In the repository settings, open **Pages** and set **Source** to **GitHub Actions**.
3. Push to `main` and wait for the **Deploy to GitHub Pages** workflow to finish.

All asset paths are relative, so the site works at a user site (`https://<name>.github.io/`) or a project site (`https://<name>.github.io/<repo>/`).

---

## Game settings (online and local)

In the online lobby, the host can open **Game Settings** on the room screen. From there:

- Choose a role mode: **Off**, **Balanced** (special roles assigned automatically), or **Custom** (pick which special roles to keep).
- In Custom mode, keep or remove individual special roles. Basic agents (Service Agent and VIRUS Agent) are always in play.
- Pick an operations preset (Beginner Game, Full Game, No Swaps, No Hidden Agendas) or turn individual operations on and off.
- Other players see a live summary of the host's choices but cannot change them.
- The host can only start when there are 5 or more players **and** at least one enabled operation per player.

Local play has the same **Game Settings** button on the register screen, with the same roles and operations choices. Choices are saved in the browser and carried into the game.

### Special roles

These roles can be added or removed in Custom mode:

- **Rogue Agent (Fake Blue)** — a VIRUS agent. The other VIRUS agents do not know you are a double agent.
- **Triple Agent (Fake Red)** — on the blue team. The VIRUS double agents think you are on their side, but you actually work for The Service.
- **Deep Cover Agent (Lying Red)** — a VIRUS agent. If someone checks your status, they see you as a Service agent.
- **Suspicious Agent (Lying Blue)** — on the blue team. If someone checks your status, they see you as a VIRUS agent.
- **Service Loyalist (Loyal Blue)** — on the blue team. Any operation that tries to swap you to the VIRUS team is cancelled.
- **VIRUS Loyalist (Loyal Red)** — a VIRUS agent. Any operation that tries to swap you to the Service team is cancelled.

The two basic roles are always in play:

- **Service Agent (Normal Blue)** — on the blue team.
- **VIRUS Agent (Normal Red)** — on the red team.

### Operations

Each player plays one secret operation per round. Here are the operations available:

- **Spy Transfer (Swap)** — choose one other agent and secretly swap agencies with them. You each now work for the agency the other used to work for.
- **Confession (Share)** — show your agency to one other agent. You must show it to exactly one other agent.
- **Secret Intel (Detector)** — choose two agents. The intel reveals if either of them is a VIRUS agent.
- **Operation: Scapegoat (Strain)** — hidden operation. You now win only if you are the one imprisoned. If you succeed, both teams lose.
- **Grudge** — hidden operation. You now win only if your chosen target is imprisoned.
- **Infatuation** — hidden operation. You now win only if your chosen target wins.
- **Sleeper Agent (Flip)** — hidden operation. You switch sides (Service becomes VIRUS, VIRUS becomes Service).
- **Secret Tip (Hidden One Random)** — hidden operation. You learn the agency of one other agent.
- **Anonymous Tip (One Random)** — you learn the agency of one other agent.
- **Danish Intelligence (One Of Two)** — you are shown two names. One is VIRUS and the other is not. You must work out which is which.
- **Old Photographs (Two Friends)** — you learn that two agents worked for the same agency at the start.
- **Deep Undercover (Undercover)** — you pick one agent and discover their true agency. If they are VIRUS, you join their cause.
- **Unfortunate Encounter (Info For Two)** — you pick one agent and the two of you see whether either of you is VIRUS.
- **Incriminating Evidence (Choose Vote Shield)** — you pass the device to another player, who chooses to give you an extra vote against you or shield you from one vote.
- **Defector (Defect)** — you may defect to the other team. A VIRUS defector loses if another VIRUS agent votes for them. A Service defector cannot vote.

The operations packs add more:

- **Base Operations** — the 10 operations above (Spy Transfer through Ancient Photographs and Incriminating Evidence is included, Defector is included too). This is the free set.
- **Deep Cover** — adds Defect, Deep Undercover, Unfortunate Encounter, Incriminating Evidence, and Spy Transfer deeper variations. (The Deep Cover Pack in the app adds more operations; this clone includes its operations in the full game preset.)

The available presets in the lobby are:

- **Beginner Game** — a smaller set of operations, good for a first game.
- **Full Game** — all operations.
- **No Swaps** — all operations except Spy Transfer.
- **No Hidden Agendas** — only operations that are not hidden.

### The Confession operation online

Confession asks the active player to show their agency to one other agent. In the online lobby, that player sees a **Show to...** picker with every other player in the room. They choose one of the other players and confirm. The chosen player then sees the confession screen.

This keeps the same rule as the original game: one agent is shown, in secret, and the host does not reveal who was picked.

---

## Project docs

- [process.md](./process.md) — full tech stack, architecture, online protocol, and file structure.
- [APK_TO_WEB.md](./APK_TO_WEB.md) — step-by-step record of how the Android APK was turned into this web app and deployed on GitHub Pages.

---

## Credits

This is a non-commercial fan clone built for learning. The original game design and art belong to their creators. The code here is a browser rebuild with an added online mode.
