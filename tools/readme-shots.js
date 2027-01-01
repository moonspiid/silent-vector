// Regenerates the images used by the README, straight into media/readme/.
// Serve the game first, then run:
//   python3 tools/net-server.py 12000
//   NODE_PATH=./node_modules node tools/readme-shots.js
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const URL = process.env.GAME_URL || 'http://127.0.0.1:12000/';
const OUT = path.join(__dirname, '..', 'media', 'readme');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const launch = (width, height) => puppeteer.launch({
  executablePath: '/usr/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--mute-audio', `--window-size=${width},${height}`],
  defaultViewport: { width, height },
});

async function open(browser, width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.setCacheEnabled(false);
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => !!window.__GAME__);
  await sleep(900);
  return page;
}

const save = (page, name, quality = 88) =>
  page.screenshot({ path: path.join(OUT, name), type: 'jpeg', quality });

// The README banner is a crop of the title screen, with the page background
// fading in over the bottom edge.
async function hero(page) {
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:120px;z-index:99999;'
      + 'pointer-events:none;background:linear-gradient(to bottom,rgba(4,8,6,0) 0%,#040806 78%)';
    document.body.appendChild(d);
  });
  await sleep(200);
  await page.screenshot({
    path: path.join(OUT, 'hero.jpg'),
    type: 'jpeg',
    quality: 92,
    clip: { x: 0, y: 120, width: 1600, height: 595 },
  });
}

(async () => {
  const browser = await launch(1600, 900);
  const page = await open(browser, 1600, 900);
  await hero(page);

  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(5); // The Citadel
  });
  await sleep(600);
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.world.lineOfSight = () => false;
    const gd = g.guards[Math.floor(g.guards.length / 2)];
    g.player.x = gd.x + 150;
    g.player.y = gd.y + 90;
    g.player.angle = Math.atan2(gd.y - g.player.y, gd.x - g.player.x);
  });
  await sleep(3400);
  await save(page, 'solo-citadel.jpg');
  await browser.close();

  // Co-op: two browsers on the local relay, both agents at the drop point.
  const hostBrowser = await launch(1280, 800);
  const clientBrowser = await launch(1280, 800);
  const host = await open(hostBrowser, 1280, 800);
  const client = await open(clientBrowser, 1280, 800);

  await host.click('[data-action="host"]');
  await host.waitForFunction(() => !document.getElementById('screenCoop').classList.contains('hidden'), { timeout: 10000 });
  const ticket = await host.evaluate(() => document.getElementById('coopShareAutoVal').textContent);
  await host.click('#coopGo');
  await host.waitForFunction(() => window.__COOP__.myId > 0, { timeout: 20000 });

  await client.click('[data-action="join"]');
  await client.waitForFunction(() => !document.getElementById('screenCoop').classList.contains('hidden'), { timeout: 10000 });
  await client.evaluate((v) => { document.getElementById('coopAddr').value = v; }, ticket);
  await client.click('#coopGo');
  await client.waitForFunction(() => window.__COOP__.myId > 0, { timeout: 20000 });
  for (const p of [host, client]) {
    await p.waitForFunction(() => window.__COOP__.roster.length === 2, { timeout: 25000 });
  }
  await host.bringToFront();
  await sleep(500);
  await save(host, 'coop-lobby.jpg');

  await host.click('.missionCard');
  await sleep(300);
  await host.click('[data-action="deploy"]');
  await sleep(3500);
  for (const p of [host, client]) {
    await p.evaluate(() => { window.__GAME__.world.lineOfSight = () => false; });
  }
  await host.bringToFront();
  await sleep(800);
  await save(host, 'coop-host.jpg');
  await client.bringToFront();
  await sleep(700);
  await save(client, 'coop-client.jpg');
  await hostBrowser.close();
  await clientBrowser.close();

  const phoneBrowser = await launch(430, 932);
  const phone = await open(phoneBrowser, 430, 932);
  await save(phone, 'phone-title.jpg');
  await phone.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
  });
  await sleep(1200);
  await save(phone, 'phone-mission.jpg');
  await phoneBrowser.close();

  console.log('wrote', fs.readdirSync(OUT).sort().join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
