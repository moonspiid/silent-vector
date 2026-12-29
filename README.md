# SILENT VECTOR — Operation Blacksite

<p align="center">
  <a href="https://moonspiid.github.io/silent-vector/">
    <img src="media/title-mobile.png" alt="Silent Vector title screen on a phone" width="560">
  </a>
</p>

<p align="center">
  <strong><a href="https://moonspiid.github.io/silent-vector/">Play in the browser</a></strong>
</p>

<p align="center">
  <img src="media/gameplay-kilo-outpost.gif" alt="KILO OUTPOST gameplay" width="560">
</p>

<p align="center">
  <img src="media/gameplay-citadel.gif" alt="THE CITADEL gameplay" width="560">
</p>

<p align="center">
  <img src="media/gameplay-cinematic.gif" alt="Silent Vector cover" width="560">
</p>

Top-down 2D tactical stealth game, playable right in the browser. You are
agent VECTOR: infiltrate, take the objectives, get out — vision cones, alarms,
silent weapons and extraction.

| # | Mission | Setting |
| --- | --- | --- |
| 01 | KILO OUTPOST | militia transit outpost |
| 02 | RADAR STATION | coastal radar yard |
| 03 | THE VAULT | buried archive |
| 04 | HARBOR NIGHT | container port |
| 05 | IRON BUNKER | underground command bunker |
| 06 | THE CITADEL | fortress HQ |

## Run the game

The game uses ES modules: it needs a small HTTP server (no `file://`).

```bash
cd project
python3 -m http.server 12000
```

Then open <http://localhost:12000/>. Add `?unlock` to the URL to unlock every
mission (handy for trying a specific mission).

## Controls

| Action | Keyboard / mouse |
| --- | --- |
| Move | WASD / ZQSD / arrows |
| Aim | Mouse |
| Fire / strike | Left click |
| Reload | R |
| Interact (loot, sabotage) | hold E, standing still |
| Switch weapon | 1 knife · 2 SD pistol · 3 MP5 · wheel |
| Sprint (loud) | Shift |
| Crouch (quiet) | Ctrl or C |
| Mute | M |
| Tactical map | T, or click the minimap |
| Pause | Esc |

The minimap in the top right shows the whole floor and is always clickable:
tap or click it (or press `T`) to open the tactical map full screen, with the
objectives, the extraction zone and the enemies. `T`, `Esc`, the CLOSE button
or a click outside the panel brings you back, and the run is frozen meanwhile.
The badge on the left is the agent silhouette: upright, crouched, running or
down, tinted with the stance colour.

On phone the game is **landscape only**: if the screen is in portrait, a
"ROTATE YOUR PHONE" screen appears. The GO LANDSCAPE button enters fullscreen
and locks the orientation (Android browsers); otherwise just rotate the device.
The run pauses if you go back to portrait and resumes in landscape.

Touch controls: left stick moves; tap or drag on the right side to aim and fire
at that point (or the FIRE button); ACTION / RELOAD / CROUCH / WEAPON / PAUSE
buttons. VECTOR turns toward your aim and, while firing, auto-aims at the
closest visible enemy (red brackets). Tap the objective panel header to
collapse or expand it.

## Artwork

The title and rotate screens show the built-in vector operator portrait, with a pulsing green beacon
behind it.

## Missions

1. **KILO OUTPOST** — steal the officer's files, sabotage the radio relay.
2. **RADAR STATION** — destroy two antennas, recover the radio codes.
3. **THE VAULT** — sabotage the generator, extract the server data, crack the vault.
4. **HARBOR NIGHT** — grab the shipping manifest, cut the crane winch, lift the radio codes.
5. **IRON BUNKER** — kill the generator, take the launch codes, burn the comms room.
6. **THE CITADEL** — take the command codes, destroy the AA battery, blow the fuel depot, recover the prisoner list.

Each mission ends with an extraction. Progress is saved in the browser
(`localStorage`).

## Mechanics

- Guards see in a cone with real line of sight (walls and crates block it).
- Detection builds up progressively: crouching, sitting in a bush or breaking
  sight brings it down. An alarm warns nearby guards.
- Noise matters: sprinting is heard, the SD pistol almost not, the MP5 draws
  the whole area. The knife is completely silent.
- Guards patrol, investigate a noise or a body, then resume their round.
  Snipers hold still but cover long lines.
- Orientation: compass at the top of the screen (heading in degrees, cardinals,
  objective bearings), compass rose on phone, north marker on the tacmap.

## Sound

Everything is synthesized in WebAudio (no external files): layered shots
(filtered noise + low thump), footsteps, reload clicks, impacts, alarm, pickups
and stings, with a small reverb and a master compressor. SOUND: ON/OFF on the
title screen.

Each mission has its own soundtrack, which gets slightly louder when a guard
spots you. MUSIC: ON/OFF on the title screen.

Music: Kevin MacLeod (incompetech.com), licensed under Creative Commons
Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/).

| Mission | Track |
| --- | --- |
| 01 KILO OUTPOST | Impact Prelude |
| 02 RADAR STATION | Volatile Reaction |
| 03 THE VAULT | The Descent |
| 04 HARBOR NIGHT | Five Armies |
| 05 IRON BUNKER | Crypto |
| 06 THE CITADEL | Hidden Agenda |

Tracks are re-encoded to 96 kbps MP3 to keep the download small.

Copyright © 2026 [moonspiid](https://twitter.com/moonspiid).

## Tech

- HTML5 Canvas 2D and ES modules, no build step. The only static assets are the
  mission tracks (`assets/music/`); the operator portrait is inline SVG.
- Sounds and ambience synthesized with WebAudio.
- Maps drawn from tile plans (walls, buildings, doors, crates, bushes, fences),
  light occlusion and vision cones computed by raycasting.
- Pre-rendered map, real-time HUD and minimap.

## Verification scripts

End-to-end checks drive Chromium through `puppeteer-core`:

```bash
npm i puppeteer-core
NODE_PATH=./node_modules node tools/game.js    # full run, 27 checks
NODE_PATH=./node_modules node tools/ai.js      # noise, alarm, chase, A*
NODE_PATH=./node_modules node tools/touch.js   # touch, landscape, auto-aim
NODE_PATH=./node_modules node tools/audio.js   # every sound produces signal
NODE_PATH=./node_modules node tools/stages.js  # every mission loads
```

`tools/shots.js` regenerates screenshots into `tools/shots/` (git-ignored).
