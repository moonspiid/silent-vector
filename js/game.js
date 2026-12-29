import { LEVELS } from './levels.js';
import { buildWorld, TS } from './world.js';
import { Bullet, Guard, Particle, Pickup, Player } from './entities.js';
import { Renderer } from './render.js';
import { clamp, dist, formatTime } from './util.js';

const GARRISON_PER_MISSION = 6;

export class Game {
  constructor(opts) {
    this.canvas = opts.canvas;
    this.sound = opts.sound;
    this.renderer = new Renderer(opts.canvas, opts.minimap);

    this.el = {
      hud: document.getElementById('hud'),
      healthFill: document.getElementById('healthFill'),
      ammoNow: document.getElementById('ammoNow'),
      ammoRes: document.getElementById('ammoRes'),
      weaponName: document.getElementById('weaponName'),
      reloadBar: document.getElementById('reloadBar'),
      reloadFill: document.getElementById('reloadFill'),
      objectiveList: document.getElementById('objectiveList'),
      missionName: document.getElementById('missionName'),
      alertBanner: document.getElementById('alertBanner'),
      toast: document.getElementById('toast'),
      stancePanel: document.getElementById('stancePanel'),
      stanceLabel: document.getElementById('stanceLabel'),
    };

    this.state = 'title';
    this.levelIndex = 0;
    this.level = null;
    this.world = null;
    this.player = null;
    this.guards = [];
    this.bullets = [];
    this.particles = [];
    this.pickups = [];
    this.objectives = [];
    this.extraction = null;
    this.extractionActive = false;
    this.cam = { x: 0, y: 0 };
    this.shakeAmt = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.damageFlash = 0;
    this.alertFlash = 0;
    this.alertBannerT = 0;
    this.time = 0;
    this.frameNo = 0;
    this.mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, down: false };
    this.keys = new Set();
    this.stats = this.freshStats();
    this.cb = {};
    this.overview = new URLSearchParams(window.location.search).has('overview');
    this.mapOpen = false;
    this._hudDirty = true;
    this._toastTimer = null;
    this._alertOn = false;
    this._detectWarned = false;

    this.renderer.resize();
    this.setupInput();
    window.addEventListener('resize', () => this.renderer.resize());
  }

  freshStats() {
    return { kills: 0, takedowns: 0, shots: 0, alarms: 0, time: 0, detected: 0 };
  }

  setCallbacks(cb) {
    this.cb = cb;
  }

  setupInput() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        this.keys.add(e.code);
        return;
      }
      this.keys.add(e.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.code === 'Escape') {
        if (this.mapOpen) this.toggleMap();
        else this.togglePause();
        return;
      }
      if (e.code === 'KeyT') {
        this.toggleMap();
        return;
      }
      if (e.code === 'KeyM') {
        this.toggleMute();
        return;
      }
      if (this.state !== 'playing') return;
      if (e.code === 'KeyR') this.player.startReload(this);
      if (e.code === 'Digit1') this.selectWeapon(0);
      if (e.code === 'Digit2') this.selectWeapon(1);
      if (e.code === 'Digit3') this.selectWeapon(2);
      if (e.code === 'KeyQ') this.selectWeapon((this.player.wi + 1) % this.player.weapons.length);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });

    window.addEventListener('mousemove', (e) => {
      if (this.touch) return;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    window.addEventListener('mousedown', (e) => {
      if (this.touch) return;
      if (e.button === 0) this.mouse.down = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => {
      if (this.state !== 'playing') return;
      const dir = e.deltaY > 0 ? 1 : -1;
      this.selectWeapon((this.player.wi + dir + this.player.weapons.length) % this.player.weapons.length);
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.togglePause();
    });
  }

  toggleMute() {
    this.sound.setMuted(!this.sound.muted);
    this.toast(this.sound.muted ? 'SOUND OFF' : 'SOUND ON', 1200);
  }

  selectWeapon(i) {
    if (!this.player || this.player.dead) return;
    if (i === this.player.wi) return;
    this.player.wi = i;
    this.player.reloadT = 0;
    this.player.fireCd = Math.max(this.player.fireCd, 0.2);
    this.sound.click();
    this._hudDirty = true;
  }

  toggleMap() {
    if (this.state !== 'playing' && !this.mapOpen) return;
    this.mapOpen = !this.mapOpen;
    this.keys.clear();
    this.mouse.down = false;
    this.cb.onMap && this.cb.onMap(this.mapOpen);
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.cb.onPause && this.cb.onPause(true);
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.cb.onPause && this.cb.onPause(false);
    }
  }

  garrison(level, levelIndex) {
    const count = levelIndex * GARRISON_PER_MISSION;
    if (count <= 0) return [];
    const world = this.world;
    const start = level.playerStart;
    const open = [];
    const seen = new Uint8Array(world.w * world.h);
    const queue = [[start.x, start.y]];
    seen[start.y * world.w + start.x] = 1;
    while (queue.length) {
      const [x, y] = queue.pop();
      if (!world.walkableTile(x, y)) continue;
      open.push([x, y]);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= world.w || ny >= world.h) continue;
        const k = ny * world.w + nx;
        if (seen[k]) continue;
        seen[k] = 1;
        queue.push([nx, ny]);
      }
    }
    const far = open.filter(([x, y]) => Math.abs(x - start.x) + Math.abs(y - start.y) > 16);
    const spots = [];
    const types = ['pistol', 'rifle', 'smg'];
    for (let i = 0; i < count && far.length; i++) {
      let pick = null;
      for (let tries = 0; tries < 60 && !pick; tries++) {
        const cand = far[(Math.random() * far.length) | 0];
        if (spots.some(([x, y]) => Math.abs(x - cand[0]) + Math.abs(y - cand[1]) < 3)) continue;
        pick = cand;
      }
      if (!pick) break;
      spots.push(pick);
    }
    return spots.map(([tx, ty], i) => {
      const gd = new Guard(tx, ty, {
        x: tx,
        y: ty,
        face: ((Math.random() * 4) | 0) * 90,
        type: types[i % types.length],
      });
      gd.idx = level.guards.length + i;
      return gd;
    });
  }

  start(levelIndex) {
    const level = LEVELS[levelIndex];
    this.levelIndex = levelIndex;
    this.level = level;
    this.world = buildWorld(level);
    this.renderer.setLevel(this);
    this.player = new Player((level.playerStart.x + 0.5) * TS, (level.playerStart.y + 0.5) * TS);
    this.player.wi = 1;
    this.guards = level.guards.map((spec, i) => {
      const tx = spec.path ? spec.path[0][0] : spec.x;
      const ty = spec.path ? spec.path[0][1] : spec.y;
      const gd = new Guard(tx, ty, spec);
      gd.idx = i;
      if (gd.patrol) gd.pathIdx = 1 % gd.patrol.length;
      return gd;
    });
    this.guards.push(...this.garrison(level, levelIndex));
    this.bullets = [];
    this.particles = [];
    this.pickups = level.pickups.map((p) => new Pickup(p.type, (p.x + 0.5) * TS, (p.y + 0.5) * TS));
    this.objectives = level.objectives.map((o) => ({
      ...o,
      x: (o.x + 0.5) * TS,
      y: (o.y + 0.5) * TS,
      dur: o.type === 'destroy' ? 3.4 : 2.2,
      progress: 0,
      done: false,
    }));
    const z = level.extraction;
    this.extraction = { x: z.x * TS, y: z.y * TS, w: z.w * TS, h: z.h * TS };
    this.extractionActive = false;
    this.stats = this.freshStats();
    this.time = 0;
    this.autoTarget = null;
    if (this.touch) this.touch.hasAim = false;
    this.shakeAmt = 0;
    this.damageFlash = 0;
    this.alertFlash = 0;
    this.alertBannerT = 0;
    this._alertOn = false;
    this._detectWarned = false;
    const zoom0 = this.renderer.zoom || 1;
    const vw0 = window.innerWidth / zoom0;
    const vh0 = window.innerHeight / zoom0;
    this.cam.x = clamp(this.player.x - vw0 / 2, -vw0 / 2, Math.max(-vw0 / 2, this.world.w * TS - vw0 / 2));
    this.cam.y = clamp(this.player.y - vh0 / 2, -vh0 / 2, Math.max(-vh0 / 2, this.world.h * TS - vh0 / 2));
    this.el.missionName.textContent = level.name;
    this.state = 'playing';
    this.el.hud.classList.remove('hidden');
    this.el.alertBanner.classList.remove('on');
    this._hudDirty = true;
    this.updateHud(true);
    this.sound.startMissionMusic(levelIndex);
    this.sound.setMusicIntensity(0.15);
    this.toast(`DEPLOYED — ${level.name}`, 2600);
    if (levelIndex === 0) {
      setTimeout(() => { if (this.state === 'playing') this.toast('LIGHT CONES = ENEMY FIELD OF VIEW', 3200); }, 3200);
      setTimeout(() => { if (this.state === 'playing') this.toast('[E] TO SABOTAGE · THE KNIFE IS SILENT', 3200); }, 7000);
    }
  }

  stop() {
    this.mapOpen = false;
    this.state = 'title';
    this.el.hud.classList.add('hidden');
  }

  frame(dt) {
    if (this.touch) {
      const ui = document.getElementById('touchUI');
      if (ui) ui.classList.toggle('hidden', this.state !== 'playing');
    }
    this.frameNo++;
    if (this.state === 'playing' && !this.mapOpen) this.update(dt);
    // Menus blur the frozen canvas, so there is nothing to redraw while paused.
    if (this.world && (this.state === 'playing' || this.overview)) this.renderer.render(this);
  }

  update(dt) {
    const p = this.player;
    this.time += dt;
    this.stats.time += dt;

    const zoom = this.renderer.zoom || 1;
    const wx = this.mouse.x / zoom + this.cam.x;
    const wy = this.mouse.y / zoom + this.cam.y;
    let mx = 0, my = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

    let aim;
    if (this.touch) {
      mx += this.touch.mx;
      my += this.touch.my;
      const moving = Math.hypot(mx, my) > 0.1;
      const aiming = this.touch.aimActive || this.touch.firing;
      if (this.touch.hasAim && (aiming || !moving)) aim = this.touch.aim;
      else if (moving) aim = Math.atan2(my, mx);
      else aim = p.angle;
      this.autoTarget = null;
      if (this.touch.firing) {
        const t = this.pickAutoTarget(aim);
        if (t) {
          aim = Math.atan2(t.y - p.y, t.x - p.x);
          this.autoTarget = t;
        }
      }
    } else {
      aim = Math.atan2(wy - p.y, wx - p.x);
      this.autoTarget = null;
    }
    const input = {
      mx, my,
      aim,
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      crouch: this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC') || !!(this.touch && this.touch.crouch),
      fire: (this.mouse.down || !!(this.touch && this.touch.firing)) && !p.dead,
    };
    p.update(this, dt, input);

    for (const gd of this.guards) gd.update(this, dt);
    let det = 0;
    for (const gd of this.guards) if (!gd.dead && gd.detect > det) det = gd.detect;
    this.detection = det;
    let hot = false;
    for (const gd of this.guards) if (!gd.dead && gd.state === 'alert') { hot = true; break; }
    this.sound.setMusicIntensity(hot ? 1 : Math.min(0.7, det));

    for (const b of this.bullets) b.update(this, dt);
    this.bullets = this.bullets.filter((b) => !b.dead);

    for (const pt of this.particles) pt.update(dt);
    this.particles = this.particles.filter((pt) => pt.life > 0);
    if (this.particles.length > 420) this.particles.splice(0, this.particles.length - 420);

    this.updatePickups();
    this.updateInteraction(dt);
    this.updateCamera(dt);

    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 26);
    this.shakeX = this.shakeAmt > 0.05 ? (Math.random() - 0.5) * this.shakeAmt : 0;
    this.shakeY = this.shakeAmt > 0.05 ? (Math.random() - 0.5) * this.shakeAmt : 0;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    this.alertFlash = Math.max(0, this.alertFlash - dt * 1.2);

    if (this.alertBannerT > 0) {
      this.alertBannerT -= dt;
      if (this.alertBannerT <= 0) this.el.alertBanner.classList.remove('on');
    }

    if (p.dead) {
      if (p.deathT > 1.1 && this.state === 'playing') {
        this.state = 'dead';
        this.sound.stopMusic(2.5);
        this.sound.lose();
        this.cb.onLose && this.cb.onLose(this.stats);
      }
    } else if (this.extractionActive && this.inExtraction(p.x, p.y)) {
      this.state = 'won';
      this.sound.stopMusic(2.5);
      this.sound.win();
      this.cb.onWin && this.cb.onWin(this.stats);
    }

    this.updateHud(false);
  }

  pickAutoTarget(base) {
    const p = this.player;
    let best = null;
    let bestScore = Infinity;
    for (const gd of this.guards) {
      if (gd.dead) continue;
      const d = Math.hypot(gd.x - p.x, gd.y - p.y);
      if (d > 360) continue;
      if (!this.world.lineOfSight(p.x, p.y, gd.x, gd.y)) continue;
      const ang = Math.atan2(gd.y - p.y, gd.x - p.x);
      const diff = Math.abs(Math.atan2(Math.sin(ang - base), Math.cos(ang - base)));
      const score = d * 0.6 + diff * 140;
      if (score < bestScore) { bestScore = score; best = gd; }
    }
    return best;
  }

  compassHeading() {
    const a = this.player ? this.player.angle : 0;
    return ((a * 180) / Math.PI + 90 + 360) % 360;
  }

  inExtraction(x, y) {
    const z = this.extraction;
    return z && x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h;
  }

  updateCamera() {
    const p = this.player;
    const zoom = this.renderer.zoom || 1;
    const vw = window.innerWidth / zoom, vh = window.innerHeight / zoom;
    const worldW = this.world.w * TS, worldH = this.world.h * TS;
    let tx = p.x - vw / 2;
    let ty = p.y - vh / 2;
    if (worldW < vw) tx = (worldW - vw) / 2;
    else tx = clamp(tx, -vw / 2, worldW - vw / 2);
    if (worldH < vh) ty = (worldH - vh) / 2;
    else ty = clamp(ty, -vh / 2, worldH - vh / 2);
    this.cam.x = tx;
    this.cam.y = ty;
  }

  updatePickups() {
    const p = this.player;
    if (p.dead) return;
    for (const pk of this.pickups) {
      if (pk.taken) continue;
      if (dist(p.x, p.y, pk.x, pk.y) > 26) continue;
      pk.taken = true;
      this.sound.pickup();
      if (pk.type === 'ammo') {
        p.weapons[1].reserve = Math.min(96, p.weapons[1].reserve + 24);
        p.weapons[2].reserve = Math.min(180, p.weapons[2].reserve + 60);
        this.toast('AMMO PICKED UP', 1400);
      } else {
        p.hp = Math.min(p.maxHp, p.hp + 40);
        this.toast('HEALTH +40', 1400);
      }
      this._hudDirty = true;
    }
  }

  updateInteraction(dt) {
    const p = this.player;
    if (p.dead) return;
    let target = null;
    for (const o of this.objectives) {
      if (o.done) continue;
      if (dist(p.x, p.y, o.x, o.y) < 56) { target = o; break; }
    }
    this.interactTarget = target;
    const holding = this.keys.has('KeyE') && target && !p.moving;
    for (const o of this.objectives) {
      if (o.done) continue;
      if (o === target && holding) {
        o.progress += dt;
        if (o.progress >= o.dur) this.completeObjective(o);
      } else if (o.progress > 0) {
        o.progress = Math.max(0, o.progress - dt * 1.6);
      }
    }
  }

  completeObjective(o) {
    o.done = true;
    o.progress = o.dur;
    this._hudDirty = true;
    this.sound.objective();
    if (o.type === 'destroy') {
      this.explode(o.x, o.y);
      this.makeNoise(o.x, o.y, 760, 'shot');
      for (const gd of this.guards) {
        if (!gd.dead && dist(gd.x, gd.y, o.x, o.y) < 110) gd.kill(this, false);
      }
      this.toast('TARGET DESTROYED', 2200);
    } else {
      this.toast('OBJECTIVE COMPLETE', 2200);
    }
    if (this.objectives.every((ob) => ob.done)) {
      this.extractionActive = true;
      this.toast('ALL OBJECTIVES DONE — EXTRACTION OPEN', 3400);
      this._hudDirty = true;
    }
  }

  explode(x, y) {
    this.shakeAmt = 15;
    this.alertFlash = 0.8;
    this.particles.push(new Particle(x, y, 0, 0, 0.22, '255,230,170', 30, 'flash', 0));
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 80 + Math.random() * 320;
      this.particles.push(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.5 + Math.random() * 0.6, '255,170,70', 2 + Math.random() * 2, 'spark', 3));
    }
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 20 + Math.random() * 90;
      this.particles.push(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 1 + Math.random() * 0.8, '90,90,85', 10 + Math.random() * 10, 'smoke', 1.4));
    }
    this.sound.explode();
  }

  alertGuard(guard, silent) {
    if (guard.dead) return;
    const wasAlert = guard.state === 'alert';
    guard.enterAlert(this);
    if (silent || wasAlert) return;
    this.stats.alarms++;
    this.stats.detected++;
    this.alertFlash = 1;
    this.alertBannerT = 3.2;
    this.el.alertBanner.classList.add('on');
    if (this.time - (this._lastAlarmAt || -9) > 0.9) {
      this._lastAlarmAt = this.time;
      this.sound.alarm();
      this.sound.detected();
    }
    const p = this.player;
    for (const other of this.guards) {
      if (other === guard || other.dead || other.state === 'alert') continue;
      const d = dist(other.x, other.y, guard.x, guard.y);
      if (d > 760) continue;
      if (d < 380 || this.world.lineOfSight(other.x, other.y, guard.x, guard.y)) {
        other.detect = Math.max(other.detect, 0.85);
        other.startSearch(this, { x: p.x, y: p.y });
        other.face(p.x, p.y, 1, 4);
      }
    }
  }

  makeNoise(x, y, radius, kind) {
    for (const gd of this.guards) {
      if (gd.dead) continue;
      const d = dist(gd.x, gd.y, x, y);
      if (d <= radius) gd.hear(this, x, y, kind);
    }
  }

  addBullet(b) {
    this.bullets.push(b);
  }

  addMuzzle(x, y, angle, pow = 1) {
    this.particles.push(new Particle(
      x + Math.cos(angle) * 6, y + Math.sin(angle) * 6,
      Math.cos(angle) * 40, Math.sin(angle) * 40,
      0.06, '255,240,190', 4 * pow, 'flash', 0,
    ));
    for (let i = 0; i < 3; i++) {
      const a = angle + (Math.random() - 0.5) * 0.9;
      const s = 120 + Math.random() * 160;
      this.particles.push(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.12 + Math.random() * 0.1, '255,200,120', 1.3, 'spark', 6));
    }
  }

  addImpact(x, y, angle) {
    for (let i = 0; i < 5; i++) {
      const a = angle + Math.PI + (Math.random() - 0.5) * 1.7;
      const s = 50 + Math.random() * 170;
      this.particles.push(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.18 + Math.random() * 0.22, '255,190,110', 1.3, 'spark', 5));
    }
    this.particles.push(new Particle(x, y, 0, 0, 0.3, '120,120,110', 4, 'smoke', 1));
  }

  addBlood(x, y, angle, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * 2.4;
      const s = 40 + Math.random() * 150;
      this.particles.push(new Particle(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.35 + Math.random() * 0.4, '150,22,22', 1.6 + Math.random() * 2, 'dot', 5));
    }
  }

  addSlash(x, y, angle) {
    this.particles.push(new Particle(x, y, angle, 0, 0.16, 'all', 24, 'slash', 0));
  }

  shake(amount) {
    this.shakeAmt = Math.min(18, this.shakeAmt + amount);
  }

  onPlayerHurt(amount, fromX, fromY) {
    this.damageFlash = Math.min(0.75, this.damageFlash + 0.18 + amount / 240);
    this.shakeAmt = Math.min(18, this.shakeAmt + 2.4);
    this.sound.hurt();
    this._hudDirty = true;
  }

  onPlayerDeath() {
    this.alertFlash = 0.9;
    this.sound.lose();
  }

  toast(msg, ms = 2200) {
    const el = this.el.toast;
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('on'), ms);
  }

  updateHud(force) {
    if (!this.player) return;
    const p = this.player;
    const stance = p.dead ? 'down' : p.crouching ? 'crouched' : p.sprinting ? 'running' : p.moving ? 'walking' : 'standing';
    if (stance !== this._stance) {
      this._stance = stance;
      this.el.stancePanel.dataset.stance = stance;
      this.el.stanceLabel.textContent = stance.toUpperCase();
    }
    const w = p.weapon();
    const hp = Math.max(0, Math.round(p.hp));
    const ammoKey = w.kind === 'gun' ? `${w.mag}/${w.reserve}` : 'melee';
    const doneCount = this.objectives.reduce((n, o) => n + (o.done ? 1 : 0), 0);
    const sig = `${hp}|${w.id}|${ammoKey}|${doneCount}|${this.extractionActive}`;
    if (force || sig !== this._hudSig) {
      this._hudSig = sig;
      this.el.healthFill.style.width = `${(p.hp / p.maxHp) * 100}%`;
      this.el.healthFill.classList.toggle('low', p.hp <= 35);
      this.el.ammoNow.textContent = w.kind === 'gun' ? w.mag : '∞';
      this.el.ammoRes.textContent = w.kind === 'gun' ? ` / ${w.reserve}` : '';
      this.el.weaponName.textContent = w.name;
      this._hudDirty = true;
    }
    const reloading = p.reloadT > 0 && w.kind === 'gun';
    if (reloading) {
      this.el.reloadBar.classList.remove('hidden');
      this.el.reloadFill.style.width = `${(1 - p.reloadT / w.reload) * 100}%`;
    } else if (this._reloadShown) {
      this.el.reloadBar.classList.add('hidden');
    }
    this._reloadShown = reloading;
    if (!this._hudDirty) return;
    this._hudDirty = false;
    const rows = this.objectives.map((o) => {
      const cls = o.done ? 'obj done' : 'obj';
      return `<div class="${cls}"><span class="box"></span><span>${o.label}</span></div>`;
    });
    if (this.objectives.length > 0) {
      const done = this.objectives.every((o) => o.done);
      if (this.extractionActive) {
        rows.push('<div class="obj active"><span class="box"></span><span>Reach the extraction zone</span></div>');
      } else {
        rows.push(`<div class="obj${done ? ' done' : ''}"><span class="box"></span><span>Extraction locked</span></div>`);
      }
    }
    this.el.objectiveList.innerHTML = rows.join('');
    const countEl = document.getElementById('missionCount');
    if (countEl) countEl.textContent = `${doneCount}/${this.objectives.length}`;
  }
}

export { LEVELS, formatTime };
