// Screenshots used by the README. Serve the game first:
//   python3 tools/net-server.py 12000
//   NODE_PATH=./node_modules node tools/readme-shots.js
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

const URL = process.env.GAME_URL || 'http://127.0.0.1:12000/';
const OUT = path.join(__dirname, '..', 'media', 'readme');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function launch(width, height) {
  return puppeteer.launch({
    executablePath: '/usr/bin/chromium',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--mute-audio', `--window-size=${width},${height}`],
    defaultViewport: { width, height },
  });
}

async function open(browser, width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.setCacheEnabled(false);
  await page.goto(URL, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => !!window.__GAME__);
  await sleep(900);
  return page;
}

const shot = (page, name) => page.screenshot({ path: path.join(OUT, name) });

(async () => {
  const W = 1600;
  const H = 900;
  const browser = await launch(W, H);

  const page = await open(browser, W, H);
  await shot(page, 'title.png');

  await page.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
  });
  await sleep(700);
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.world.lineOfSight = () => false;
    const gd = g.guards[Math.floor(g.guards.length / 3)];
    g.player.x = gd.x + 170;
    g.player.y = gd.y + 110;
    g.player.angle = Math.atan2(gd.y - g.player.y, gd.x - g.player.x);
    g.mouse.x = 1180;
    g.mouse.y = 460;
  });
  await sleep(4000);
  await shot(page, 'solo-1.png');

  await page.evaluate(() => { window.__GAME__.start(5); });
  await sleep(700);
  await page.evaluate(() => {
    const g = window.__GAME__;
    g.world.lineOfSight = () => false;
    const gd = g.guards[Math.floor(g.guards.length / 2)];
    g.player.x = gd.x + 150;
    g.player.y = gd.y + 90;
    g.player.angle = Math.atan2(gd.y - g.player.y, gd.x - g.player.x);
  });
  await sleep(3200);
  await shot(page, 'solo-2.png');
  await browser.close();

  // Co-op: two browsers, local LAN relay, both in the same mission.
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
  await shot(host, 'coop-lobby.png');

  await host.click('.missionCard');
  await sleep(300);
  await host.click('[data-action="deploy"]');
  await sleep(3500);
  for (const p of [host, client]) {
    await p.evaluate(() => { window.__GAME__.world.lineOfSight = () => false; });
  }
  await host.bringToFront();
  await sleep(800);
  await host.screenshot({ path: path.join(OUT, 'coop-host.png') });
  await client.bringToFront();
  await sleep(700);
  await client.screenshot({ path: path.join(OUT, 'coop-client.png') });
  await hostBrowser.close();
  await clientBrowser.close();

  // Phone layout.
  const phoneBrowser = await launch(430, 932);
  const phone = await open(phoneBrowser, 430, 932);
  await shot(phone, 'phone-title.png');
  await phone.evaluate(() => {
    document.querySelectorAll('.screen').forEach((s) => s.classList.add('hidden'));
    window.__GAME__.start(0);
  });
  await sleep(900);
  await shot(phone, 'phone-mission.png');
  await phoneBrowser.close();

  console.log('wrote', fs.readdirSync(OUT).join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
