import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const DIST_DIR = '/workspace/ai-big-brother-3d/dist';
const SHOTS_DIR = '/workspace/ai-big-brother-3d-shots';
const PORT = 4177;
const CDP_PORT = 9229;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.json': 'application/json',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const chrome = spawn('/usr/bin/google-chrome', [
  '--headless=new',
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--window-size=1440,900',
  `--remote-debugging-port=${CDP_PORT}`,
  `http://127.0.0.1:${PORT}/`
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let wsUrl = null;
for (let i = 0; i < 40; i++) {
  try {
    const resp = await fetch(`http://127.0.0.1:${CDP_PORT}/json`);
    const list = await resp.json();
    const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
  } catch {}
  await sleep(250);
}
if (!wsUrl) throw new Error('Chrome CDP target did not appear');

const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve);
  ws.addEventListener('error', reject);
});

let msgId = 1;
const pending = new Map();
const errors = [];

ws.addEventListener('message', (ev) => {
  const data = JSON.parse(ev.data.toString());
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(new Error(data.error.message));
    else resolve(data.result);
  } else if (data.method === 'Runtime.exceptionThrown') {
    errors.push('EXCEPTION: ' + JSON.stringify(data.params.exceptionDetails?.text || data.params));
  } else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
    errors.push('CONSOLE ERROR: ' + data.params.args.map((a) => a.value || a.description).join(' '));
  }
});

function cdp(method, params = {}) {
  const id = msgId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evalJs(expression) {
  const res = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) {
    errors.push('EVAL EXCEPTION: ' + JSON.stringify(res.exceptionDetails));
  }
  return res.result?.value;
}

async function screenshot(filename) {
  const { data } = await cdp('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS_DIR, filename), Buffer.from(data, 'base64'));
}

await cdp('Runtime.enable');
await cdp('Page.enable');
await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// Wait until all 6 characters are loaded
for (let i = 0; i < 60; i++) {
  const ready = await evalJs('Boolean(window.__bb3d && window.__bb3d.renderer && window.__bb3d.renderer.charManager && window.__bb3d.renderer.charManager.actors.size === 6)');
  if (ready) break;
  await sleep(250);
}

const info = await evalJs(`({
  actors: window.__bb3d.renderer.charManager.actors.size,
  usedRealModels: window.__bb3d.renderer.charManager.usedRealModels,
  usedFallbacks: window.__bb3d.renderer.charManager.usedFallbacks,
  pixelRes: window.__bb3d.renderer.pipeline.renderWidth + 'x' + window.__bb3d.renderer.pipeline.renderHeight
})`);

// Run 3 simulation ticks
for (let i = 0; i < 3; i++) {
  await evalJs('window.__bb3d.sim.stepTurn()');
  await sleep(900);
}

const fps = await evalJs('window.__bb3d.renderer.getFps()');

// Shot 1: Overview (ALL CAMS)
await evalJs('window.__bb3d.setCameraMode("all")');
await sleep(900);
await screenshot('01-overview.png');

// Shot 2: Close room cam with 2 housemates interacting + caption
await evalJs(`(() => {
  const { sim, renderer, setCameraMode } = window.__bb3d;
  const elena = sim.getHousemate('elena');
  const marco = sim.getHousemate('marco');
  elena.roomId = 'living_room';
  marco.roomId = 'living_room';
  const aElena = renderer.charManager.actors.get('elena');
  const aMarco = renderer.charManager.actors.get('marco');
  if (aElena) { aElena.roomId = 'living_room'; aElena.root.position.set(-10.5, 0.08, -4.8); }
  if (aMarco) { aMarco.roomId = 'living_room'; aMarco.root.position.set(-8.6, 0.08, -4.2); }
  setCameraMode('living_room');
  renderer.moveAndAct({
    agent: elena,
    target: marco,
    fromRoomId: 'living_room',
    toRoomId: 'living_room',
    actionDef: { key: 'argue', label: 'Argue', animation: 'argue', emote: 'argue' },
    speech: 'Marco, everyone in the house heard what you whispered in the hallway!',
    spotId: 'rug_center'
  });
})()`);
await sleep(1300);
await screenshot('02-room-cam.png');

// Shot 3: Diary Room confessional + Night-Vision (place Elena near diary door so she walks in and sits on the red armchair cleanly)
await evalJs(`(() => {
  const { sim, renderer, setCameraMode, setNightVisionUI } = window.__bb3d;
  const elena = sim.getHousemate('elena');
  elena.roomId = 'diary_room';
  const aElena = renderer.charManager.actors.get('elena');
  if (aElena) { aElena.roomId = 'diary_room'; aElena.root.position.set(11.3, 0.08, -6.4); }
  setCameraMode('diary_room');
  setNightVisionUI(true);
  return sim.triggerConfessional('elena');
})()`);
await sleep(1400);
await screenshot('03-diary-night.png');

console.log('VERIFY_RESULT:', JSON.stringify({ ...info, fps, errorCount: errors.length, errors }, null, 2));

ws.close();
chrome.kill('SIGTERM');
server.close();
