import { Sound } from './audio.js';
import { Game, LEVELS, formatTime } from './game.js';
import { clamp } from './util.js';
import { initTouch } from './touch.js';

const sound = new Sound();
const canvas = document.getElementById('game');
const minimap = document.getElementById('minimap');
const game = new Game({ canvas, minimap, sound });
window.__GAME__ = game;
initTouch(game);

const screens = {
  title: document.getElementById('screenTitle'),
  help: document.getElementById('screenHelp'),
  brief: document.getElementById('screenBrief'),
  pause: document.getElementById('screenPause'),
  fail: document.getElementById('screenFail'),
  win: document.getElementById('screenWin'),
};

function show(name) {
  for (const key of Object.keys(screens)) {
    screens[key].classList.toggle('hidden', key !== name);
  }
}

const PROGRESS_KEY = 'sv-progress';
const UNLOCK_ALL = new URLSearchParams(location.search).has('unlock');
let unlocked = 0;
try {
  const v = parseInt(localStorage.getItem(PROGRESS_KEY) || '0', 10);
  if (Number.isFinite(v)) unlocked = clamp(v, 0, LEVELS.length - 1);
} catch (e) { unlocked = 0; }
if (UNLOCK_ALL) unlocked = LEVELS.length - 1;

let pendingIndex = 0;

function opLabel(lv) {
  return `${lv.code} / ${String(LEVELS.length).padStart(2, '0')}`;
}

function saveProgress() {
  try { localStorage.setItem(PROGRESS_KEY, String(unlocked)); } catch (e) { /* private mode */ }
}

const cards = document.getElementById('missionCards');
cards.addEventListener('wheel', (e) => {
  if (cards.scrollWidth <= cards.clientWidth) return;
  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  cards.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });

function renderCards() {
  const wrap = document.getElementById('missionCards');
  wrap.innerHTML = '';
  LEVELS.forEach((lv, i) => {
    const b = document.createElement('button');
    const locked = i > unlocked;
    b.className = 'missionCard' + (locked ? ' locked' : '');
    const state = locked ? 'LOCKED' : i < unlocked ? 'COMPLETED' : 'AVAILABLE';
    b.innerHTML = `<div class="num">${opLabel(lv)}</div><div class="name">${lv.name}</div><div class="state">${state}</div>`;
    if (!locked) {
      b.addEventListener('click', () => { sound.ensure(); sound.click(); openBriefing(i); });
    }
    wrap.appendChild(b);
  });
  const cont = document.getElementById('btnContinue');
  cont.style.display = '';
}

function openBriefing(index) {
  pendingIndex = clamp(index, 0, LEVELS.length - 1);
  const lv = LEVELS[pendingIndex];
  document.getElementById('briefCode').textContent = opLabel(lv);
  document.getElementById('briefName').textContent = lv.name;
  const objLines = lv.objectives.map((o) => `<span class="objline">▸ ${o.label}</span>`).join('<br>');
  document.getElementById('briefText').innerHTML =
    `${lv.intro}<br><br>${objLines}<br><span class="warn">▸ Extraction: zone marked on the tacmap</span>`;
  show('brief');
}

function deploy() {
  sound.ensure();
  show(null);
  game.start(pendingIndex);
}

function toTitle() {
  sound.stopMusic(1.2);
  game.stop();
  renderCards();
  show('title');
}

function updateMuteLabel() {
  const b = document.querySelector('[data-action="mute"]');
  if (b) b.textContent = sound.muted ? 'SOUND: OFF' : 'SOUND: ON';
}

function updateMusicLabel() {
  const b = document.querySelector('[data-action="music"]');
  if (b) b.textContent = sound.musicMuted ? 'MUSIC: OFF' : 'MUSIC: ON';
}

const mapOverlay = document.getElementById('mapOverlay');
if (game.touch) {
  document.getElementById('minimapLabel').textContent = 'TACMAP';
  document.getElementById('mapHint').textContent = 'TAP TO CLOSE';
}
const bigMap = document.getElementById('bigmap');

function renderBigMap() {
  if (!game.mapOpen || !game.world) return;
  document.getElementById('mapTitle').textContent = `TACMAP — ${LEVELS[pendingIndex].name}`;
  game.renderer.drawBigMap(game, bigMap);
}

game.setCallbacks({
  onMap: (open) => {
    mapOverlay.classList.toggle('hidden', !open);
    if (open) renderBigMap();
  },
  onPause: (paused) => {
    if (paused && game.mapOpen) game.toggleMap();
    if (paused) show('pause');
    else show(null);
  },
  onWin: (stats) => {
    if (game.mapOpen) game.toggleMap();
    if (pendingIndex + 1 > unlocked && pendingIndex + 1 < LEVELS.length) {
      unlocked = pendingIndex + 1;
      saveProgress();
    }
    const wrap = document.getElementById('winStats');
    wrap.innerHTML = `
      <div class="stat"><div class="v">${formatTime(stats.time)}</div><div class="k">TIME</div></div>
      <div class="stat"><div class="v">${stats.kills}</div><div class="k">NEUTRALIZED</div></div>
      <div class="stat"><div class="v">${stats.takedowns}</div><div class="k">STEALTH KILLS</div></div>
      <div class="stat"><div class="v">${stats.alarms}</div><div class="k">ALARMS</div></div>
    `;
    const next = document.querySelector('[data-action="next"]');
    next.style.display = pendingIndex + 1 < LEVELS.length ? '' : 'none';
    show('win');
  },
  onLose: () => {
    if (game.mapOpen) game.toggleMap();
    document.getElementById('failText').textContent =
      `VECTOR was neutralized in ${LEVELS[pendingIndex].name}. The enemy is at maximum alert.`;
    show('fail');
  },
});

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  sound.ensure();
  sound.click();
  const action = btn.dataset.action;
  if (action === 'continue') openBriefing(unlocked);
  else if (action === 'help') show('help');
  else if (action === 'backToTitle') toTitle();
  else if (action === 'deploy') { lockLandscape(); deploy(); }
  else if (action === 'resume') game.togglePause();
  else if (action === 'restart') deploy();
  else if (action === 'quit') toTitle();
  else if (action === 'next') openBriefing(Math.min(pendingIndex + 1, LEVELS.length - 1));
  else if (action === 'mute') {
    sound.setMuted(!sound.muted);
    updateMuteLabel();
updateMusicLabel();
  }
  else if (action === 'music') {
    sound.setMusicMuted(!sound.musicMuted);
    updateMusicLabel();
  }
});

document.getElementById('minimapWrap').addEventListener('click', (e) => {
  e.stopPropagation();
  game.toggleMap();
});
document.getElementById('minimapWrap').addEventListener('keydown', (e) => {
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    game.toggleMap();
  }
});
document.getElementById('mapClose').addEventListener('click', (e) => {
  e.stopPropagation();
  if (game.mapOpen) game.toggleMap();
});
mapOverlay.addEventListener('click', (e) => {
  if (e.target === mapOverlay && game.mapOpen) game.toggleMap();
});
window.addEventListener('resize', () => { if (game.mapOpen) renderBigMap(); });

const missionPanel = document.getElementById('missionPanel');
document.getElementById('missionHeader').addEventListener('click', (e) => {
  e.stopPropagation();
  missionPanel.classList.toggle('collapsed');
});

function updateOrientation() {
  const portrait = window.innerHeight > window.innerWidth;
  document.documentElement.classList.toggle('portrait', portrait);
  if (!game.touch) return;
  if (portrait && game.state === 'playing') {
    game.togglePause();
    game.pausedByRotate = true;
  } else if (!portrait && game.state === 'paused' && game.pausedByRotate) {
    game.pausedByRotate = false;
    game.togglePause();
  }
}

function lockLandscape() {
  if (!game.touch) return;
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req) return;
  try {
    Promise.resolve(req.call(el, { navigationUI: 'hide' })).then(() => {
      if (screen.orientation && screen.orientation.lock) {
        return screen.orientation.lock('landscape').catch(() => {});
      }
    }).catch(() => {});
  } catch (e) { /* fullscreen refused */ }
}

document.getElementById('btnRotate').addEventListener('click', (e) => {
  e.stopPropagation();
  lockLandscape();
});
window.addEventListener('resize', updateOrientation);
window.addEventListener('orientationchange', () => setTimeout(updateOrientation, 150));

window.addEventListener('pointerdown', () => sound.ensure(), { once: false });
window.addEventListener('keydown', () => sound.ensure(), { once: false });

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  game.frame(dt);
  requestAnimationFrame(loop);
}

renderCards();
updateMuteLabel();
show('title');
updateOrientation();
requestAnimationFrame(loop);
