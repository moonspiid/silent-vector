<div align="center">
  <img src="media/readme/hero.jpg" alt="Silent Vector — title screen with the six mission cards" width="100%">
</div>

<h3 align="center">Top-down infiltration, stealth and extraction.</h3>
<p align="center">Six missions. One agent, or four on the same operation.</p>

<p align="center">
  <a href="https://moonspiid.github.io/silent-vector/">
    <img src="https://img.shields.io/badge/PLAY%20IN%20THE%20BROWSER-39ff88?style=for-the-badge&labelColor=0b0f0d" alt="Play in the browser">
  </a>
  <a href="https://github.com/moonspiid/silent-vector/releases/latest">
    <img src="https://img.shields.io/badge/DOWNLOAD%20v2.0-b9f5c9?style=for-the-badge&labelColor=0b0f0d" alt="Download the packages">
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-2.0-39ff88?labelColor=0b0f0d" alt="version 2.0">
  <img src="https://img.shields.io/badge/players-1%20to%204-39ff88?labelColor=0b0f0d" alt="1 to 4 players">
  <img src="https://img.shields.io/badge/web-android%20%C2%B7%20windows%20%C2%B7%20linux-39ff88?labelColor=0b0f0d" alt="web, Android, Windows, Linux">
  <img src="https://img.shields.io/badge/install-none-39ff88?labelColor=0b0f0d" alt="nothing to install">
  <img src="https://img.shields.io/badge/engine-canvas%202d%20%2B%20es%20modules-39ff88?labelColor=0b0f0d" alt="canvas 2D">
</p>

---

You are agent **VECTOR**. No backup, no cover. Walk into a guarded site, take
what command needs, break what command does not, and get out before the alarm
turns the map against you. Every mission fits in one screen and one coffee:
learn the patrol, pick the knife over the gun, and leave with the whole crew
alive.

No account, no install, no download: open the link and it plays. The same build
also runs as an **Android app** and as a **desktop app** for Windows and Linux.

<table>
  <tr>
    <td width="50%"><img src="media/readme/solo-citadel.jpg" alt="The Citadel, sabotaging the AA battery"></td>
    <td width="50%"><img src="media/readme/coop-host.jpg" alt="Two agents on the same mission in co-op"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Solo</b> — six hand-built sites, light cones, one alarm bar between you and the exit.</sub></td>
    <td align="center"><sub><b>Co-op</b> — two to four agents, one shared mission, live positions on the tacmap.</sub></td>
  </tr>
</table>

## The loop

- **Infiltrate.** Guards sweep with visible light cones. Crouch to stay quiet,
  sprint only when the nearest cone points the other way.
- **Steal, sabotage, rescue.** Each site asks for two or three objectives:
  files, a radio relay, an AA battery, a prisoner list. Most are done with a
  held `E` while standing still — which is exactly when you are a target.
- **Manage the noise.** A gunshot pulls every guard in earshot; a knife does
  not. Alert level never fully resets, it only cools down.
- **Extract.** Reaching the exit with the team alive is the only success.
  A fallen agent can be revived; a dead one ends the run.

## Co-op, online or on your street

<table>
  <tr>
    <td width="50%"><img src="media/readme/coop-lobby.jpg" alt="Co-op lobby showing two agents in the roster"></td>
    <td width="50%"><img src="media/readme/coop-client.jpg" alt="What the second player sees in the same mission"></td>
  </tr>
</table>

- **Over the internet.** `HOST CO-OP → ONLINE` prints a four-letter room code.
  Anyone who has that code joins with `JOIN CO-OP`. The code is a room name, not
  a password: pick your own if you want one that is hard to guess. A room holds
  the host and three agents, and both relays refuse the fifth socket. Traffic
  goes through a
  small public relay that carries game data only — there is no voice chat and
  no account.
- **On the same Wi-Fi.** `HOST CO-OP → LAN` gives a local address; peers on
  the network open it in a browser. Nothing leaves the room and the session is
  a few milliseconds faster.
- **Up to four agents.** The host device runs the simulation and streams 20
  snapshots per second; clients send only their input. If the host leaves, the
  session closes and everyone else returns to the title.
- **Co-op is separate from solo.** Missions unlocked in solo stay unlocked in
  solo; a co-op evening does not carry progress over.

## Missions

| # | Site | Setting | Objectives |
|:-:|---|---|:-:|
| 01 | **Kilo Outpost** | militia transit outpost | 2 |
| 02 | **Radar Station** | coastal radar yard | 3 |
| 03 | **The Vault** | buried archive | 3 |
| 04 | **Harbor Night** | container port | 3 |
| 05 | **Iron Bunker** | underground command bunker | 3 |
| 06 | **The Citadel** | fortress HQ | 4 |

## Controls

| Action | Keyboard and mouse | Touch (landscape) |
|---|---|---|
| Move | `WASD` / `ZQSD` / arrows | left stick |
| Aim | mouse | tap or drag on the right side |
| Fire / knife | left click | `FIRE` |
| Reload | `R` | `R` |
| Interact (loot, sabotage) | hold `E`, standing still | `E` |
| Weapons | `1` knife · `2` pistol · `3` SMG · wheel | `WEAPON` |
| Sprint (loud) | `Shift` | stick pushed to the rim |
| Crouch (quiet) | `Ctrl` or `C` | `C` |
| Tactical map | `T`, or click the minimap | tap the minimap |
| Leave the session | `Esc` | `PAUSE` |

## Under the hood

- HTML5 **canvas 2D** and **ES modules**, no bundler, no framework, no build
  step: the files you read are the files that run.
- Simulation at a fixed 60 Hz, rendering at the display rate with
  interpolation, so 120 Hz and 144 Hz screens draw every frame instead of
  repeating one twice.
- Guards, vision cones, hearing and pathfinding run on the host only; a client
  never simulates a guard.
- Shots, footsteps and the radio beeps are synthesized in WebAudio, so there are
  no sound effect files. The six soundtracks do ship, one per operation, in
  `assets/music/` (8.9 MB of MP3, CC BY 4.0, music by **Kevin MacLeod**,
  incompetech.com); the title screen fetches none of them.
- Measured on a headless browser with software rendering (pessimistic):
  **60 fps** solo, **60 fps** as co-op host at 11% script time, about 30 KB/s
  uploaded for four players.

## Run it yourself

Any static file server works for solo. For co-op on a local network, use the
bundled relay — Python standard library only, nothing to install:

```bash
python3 tools/net-server.py 12000     # prints http://<your-lan-ip>:12000/
```

On a host reachable from the internet, the same script serves the pages and
relays the session; pass `?relay=wss://your-own-relay/ws` to point the game
somewhere else.

## Packages

One build, three thin shells. The installable files are attached to the
[latest release](https://github.com/moonspiid/silent-vector/releases/latest):

| Package | Size | Notes |
|---|---:|---|
| `SilentVector-Android-v2.0.apk` | 9.5 MB | WebView shell, Android 7.0+, no Play Store, no tracking |
| `SilentVector-Windows-x64.zip` | 120 MB | Electron, unzip and run `Silent Vector.exe` |
| `SilentVector-Linux-x64.tar.gz` | 111 MB | Electron, extract and run `Silent Vector` |

All three are prebuilt from this same web build; the shell sources are kept in
the `v2.0` tag rather than in the current tree, so the repository stays a plain
static site you can drop on any server.

<table>
  <tr>
    <td width="25%"><img src="media/readme/phone-title.jpg" alt="Title screen on a phone"></td>
    <td width="25%"><img src="media/readme/phone-mission.jpg" alt="Mission on a phone, touch controls"></td>
    <td width="50%" valign="middle"><sub>The same build on a phone: landscape, a thumb stick on the left, aim and fire on the right, and the tacmap in the corner. No separate mobile version to maintain.</sub></td>
  </tr>
</table>

## Tests

End-to-end checks drive real Chromium through `puppeteer-core`; there are no
mocks and no unit-test doubles.

```bash
npm i puppeteer-core

NODE_PATH=./node_modules node tools/game.js      # a full solo run
NODE_PATH=./node_modules node tools/ai.js        # noise, alarm, chase, pathfinding
NODE_PATH=./node_modules node tools/touch.js     # touch, landscape, auto-aim
NODE_PATH=./node_modules node tools/stages.js    # every mission loads

python3 tools/net-server.py 12021 &              # co-op
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop.js         # 28 checks
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-mobile.js  # two phones
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-meet.js    # both players on screen
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-fall.js    # a downed ally

node tools/perf-check.js                         # frame rate and traffic
node tools/readme-shots.js                       # regenerate the images above
```

The public relay can be checked without a local server:

```bash
COOP_URL=https://moonspiid.github.io/silent-vector/ NODE_PATH=./node_modules node tools/coop-online.js
```

---

<p align="center">
  <sub>© 2026 <a href="https://twitter.com/moonspiid">moonspiid</a> · v2.0 · solo + co-op · built for the browser first</sub>
</p>
