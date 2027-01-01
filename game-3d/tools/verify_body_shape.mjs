import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const SHOTS_DIR = '/workspace/ai-big-brother-3d-shots';
const PORT = 4194;
const URL = `http://127.0.0.1:${PORT}/`;

fs.mkdirSync(SHOTS_DIR, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], {
  cwd: '/workspace/ai-big-brother-3d',
  stdio: ['ignore', 'pipe', 'pipe']
});

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Vite preview server did not start in time');
}

async function run() {
  await waitForServer(URL);
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--no-sandbox'
    ]
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const page = await browser.newPage({ viewport: { width: 1360, height: 800 } });
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__bb3d?.renderer?.charManager?.actors?.size === 6), { timeout: 25000 });
    await page.waitForTimeout(800);

    // Pause simulation
    const playBtnText = await page.locator('#btn-play').textContent();
    if (playBtnText && playBtnText.includes('Pause')) {
      await page.click('#btn-play');
    }

    // 1. Verify all 3 styles load 6/6 real models and inspect morph targets
    const styleReport = [];
    for (const style of ['ps1', 'realistic', 'blocky', 'ps1']) {
      await page.evaluate(async (s) => {
        await window.__bb3d.setCharacterStyle(s);
      }, style);
      await page.waitForTimeout(350);

      const info = await page.evaluate(() => {
        const cm = window.__bb3d.renderer.charManager;
        const morphSummary = {};
        for (const [id, actor] of cm.actors.entries()) {
          let meshesWithMorphs = 0;
          const keys = new Set();
          actor.model.traverse((o) => {
            if (o.isMesh && o.morphTargetDictionary) {
              meshesWithMorphs++;
              Object.keys(o.morphTargetDictionary).forEach((k) => keys.add(k));
            }
          });
          morphSummary[id] = { meshesWithMorphs, keys: [...keys].sort() };
        }
        return {
          style: cm.style,
          usedRealModels: cm.usedRealModels,
          usedFallbacks: cm.usedFallbacks,
          actorCount: cm.actors.size,
          morphSummary
        };
      });
      styleReport.push(info);
    }
    console.log('STYLE_REPORT:', JSON.stringify(styleReport.map(s => ({
      style: s.style,
      real: s.usedRealModels,
      fallbacks: s.usedFallbacks,
      elenaMorphs: s.morphSummary.elena,
      marcoMorphs: s.morphSummary.marco
    }))));

    // 2. Test persistence, style-switch re-apply, reload re-apply, and reset
    await page.evaluate(() => {
      window.__bb3d.setBodyShape('elena', { chest_size: 0.60, hips_size: 0.55, waist: -0.35, build: 0.20, height: 1.04 }, true);
    });
    await page.waitForTimeout(200);

    // Switch to realistic and back to ps1, verify influences still match
    const switchCheck = await page.evaluate(async () => {
      const readInfl = () => {
        const actor = window.__bb3d.renderer.charManager.actors.get('elena');
        const out = {};
        actor.model.traverse((o) => {
          if (o.isMesh && o.morphTargetDictionary && o.name === 'outfit_top') {
            for (const [k, idx] of Object.entries(o.morphTargetDictionary)) {
              out[k] = Number(o.morphTargetInfluences[idx].toFixed(3));
            }
          }
        });
        return { scaleY: Number(actor.model.scale.y.toFixed(4)), infl: out };
      };
      const ps1Before = readInfl();
      await window.__bb3d.setCharacterStyle('realistic');
      const realMid = readInfl();
      await window.__bb3d.setCharacterStyle('blocky');
      const blockyMid = Number(window.__bb3d.renderer.charManager.actors.get('elena').model.scale.y.toFixed(4));
      await window.__bb3d.setCharacterStyle('ps1');
      const ps1After = readInfl();
      return { ps1Before, realMid, blockyMid, ps1After };
    });
    console.log('SWITCH_CHECK:', JSON.stringify(switchCheck));

    // Reload page and verify Elena's saved body shape is restored from localStorage
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__bb3d?.renderer?.charManager?.actors?.size === 6), { timeout: 25000 });
    await page.waitForTimeout(600);
    const playBtnText2 = await page.locator('#btn-play').textContent();
    if (playBtnText2 && playBtnText2.includes('Pause')) await page.click('#btn-play');

    const reloadCheck = await page.evaluate(() => {
      const actor = window.__bb3d.renderer.charManager.actors.get('elena');
      let chestVal = null;
      actor.model.traverse((o) => {
        if (o.isMesh && o.morphTargetDictionary && o.name === 'outfit_top') {
          chestVal = Number(o.morphTargetInfluences[o.morphTargetDictionary['chest_size']].toFixed(3));
        }
      });
      return { shape: window.__bb3d.renderer.getBodyShape('elena'), chestVal };
    });
    console.log('RELOAD_CHECK:', JSON.stringify(reloadCheck));

    // 3. Screenshot 11: All 6 PS1 housemates lineup, shader OFF, close 3/4 view to judge chest & hips silhouettes
    await page.evaluate(() => {
      const r = window.__bb3d.renderer;
      const cm = r.charManager;
      // Reset all to default shape for clean baseline silhouette check
      for (const id of cm.actors.keys()) cm.resetBodyShape(id, false);
      r.setShaderEnabled(false, false);

      // Arrange all 6 in the open Garden lawn/patio (x: +1.5..+11.5, z: +3.0..+9.5 — huge open space, zero walls!)
      // Along camera-right axis (+0.707, -0.707) so all 6 stand side-by-side at equal depth!
      const order = ['elena', 'sora', 'camila', 'marco', 'devon', 'viktor'];
      const cx = 5.1, cz = 6.3, step = 0.98;
      order.forEach((id, i) => {
        const actor = cm.actors.get(id);
        if (!actor) return;
        if (actor.tween) { actor.tween.kill(); actor.tween = null; }
        const offset = (i - 2.5) * step;
        actor.root.position.set(cx + offset * 0.707, 0.08, cz - offset * 0.707);
        // 3/4 profile toward camera so chest & hips/buttocks silhouettes read clearly
        const angle = i < 3 ? 1.15 : 0.35;
        actor.facingAngle = angle;
        actor.model.rotation.y = angle;
        cm.playAnimation(id, 'idle', true);
      });

      r.camState.tx = 5.1;
      r.camState.ty = 1.15;
      r.camState.tz = 6.3;
      r.camState.viewSize = 2.05;
      r._handleResize();
      r._updateCameraImmediate();
      r.setSelected(null);
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${SHOTS_DIR}/11-ps1-smoother-lineup.png` });
    console.log('Saved 11-ps1-smoother-lineup.png');

    // 4. Screenshot 12: Inspector open with Body Shape sliders visible + Elena with non-default shape up close
    await page.evaluate(() => {
      const r = window.__bb3d.renderer;
      const cm = r.charManager;
      r.setShaderEnabled(false, false);
      window.__bb3d.selectHousemate('elena', true);
      window.__bb3d.setBodyShapePanelOpen(true);
      window.__bb3d.setBodyShape('elena', { chest_size: 0.65, hips_size: 0.65, waist: -0.40, build: 0.20, height: 1.05 }, true);

      // Position Elena and Camila side-by-side in front of camera so the difference is obvious
      const elena = cm.actors.get('elena');
      const camila = cm.actors.get('camila');
      if (elena) {
        elena.root.position.set(-8.6, 0.08, -3.8);
        elena.facingAngle = 0.65;
        elena.model.rotation.y = 0.65;
        cm.playAnimation('elena', 'idle', true);
      }
      if (camila) {
        cm.setBodyShape('camila', { chest_size: -0.45, hips_size: -0.45, waist: 0.30, build: -0.30, height: 0.96 }, false);
        camila.root.position.set(-7.1, 0.08, -3.8);
        camila.facingAngle = 0.65;
        camila.model.rotation.y = 0.65;
        cm.playAnimation('camila', 'idle', true);
      }
      // Move others aside
      ['sora', 'marco', 'devon', 'viktor'].forEach((id, i) => {
        const a = cm.actors.get(id);
        if (a) a.root.position.set(-3.0 + i * 1.2, 0.08, -6.0);
      });

      r.camState.tx = -7.85;
      r.camState.ty = 1.25;
      r.camState.tz = -3.80;
      r.camState.viewSize = 1.95;
      r._handleResize();
      r._updateCameraImmediate();
    });
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${SHOTS_DIR}/12-body-sliders.png` });
    console.log('Saved 12-body-sliders.png');

    // 5. Screenshot 13: Clipping check at min/max sliders in idle, walk, sit, hug
    await page.evaluate(() => {
      const r = window.__bb3d.renderer;
      const cm = r.charManager;
      const tests = [
        { id: 'elena',  anim: 'idle', shape: { chest_size: 0.85, hips_size: 0.85, waist: -0.65, build: 0.85, height: 1.08 } },
        { id: 'sora',   anim: 'walk', shape: { chest_size: -0.70, hips_size: -0.70, waist: 0.80, build: -0.65, height: 0.92 } },
        { id: 'camila', anim: 'sit',  shape: { chest_size: 0.85, hips_size: 0.85, waist: -0.65, build: 0.50, height: 1.04 } },
        { id: 'marco',  anim: 'hug',  shape: { chest_size: 0.85, hips_size: 0.85, waist: 0.80, build: 0.85, height: 1.08 } },
        { id: 'devon',  anim: 'walk', shape: { chest_size: -0.70, hips_size: -0.70, waist: -0.65, build: -0.65, height: 0.92 } },
        { id: 'viktor', anim: 'sit',  shape: { chest_size: 0.85, hips_size: 0.85, waist: 0.50, build: 0.85, height: 1.06 } },
      ];
      const cx = 5.1, cz = 6.3, step = 0.98;
      tests.forEach((t, i) => {
        const a = cm.actors.get(t.id);
        if (!a) return;
        cm.setBodyShape(t.id, t.shape, false);
        const offset = (i - 2.5) * step;
        a.root.position.set(cx + offset * 0.707, 0.08, cz - offset * 0.707);
        a.facingAngle = 0.85;
        a.model.rotation.y = 0.85;
        cm.playAnimation(t.id, t.anim, true);
      });
      r.camState.tx = 5.1;
      r.camState.ty = 1.15;
      r.camState.tz = 6.3;
      r.camState.viewSize = 2.15;
      r._handleResize();
      r._updateCameraImmediate();
      r.setSelected(null);
    });
    await page.waitForTimeout(550);
    await page.screenshot({ path: `${SHOTS_DIR}/13-clipping-check.png` });
    console.log('Saved 13-clipping-check.png');

    // Clean up localStorage so default state is clean
    await page.evaluate(() => {
      for (const id of window.__bb3d.renderer.charManager.actors.keys()) {
        window.__bb3d.resetBodyShape(id, true);
      }
    });

    console.log('CONSOLE_ERRORS:', consoleErrors.length);
    console.log('PAGE_ERRORS:', pageErrors.length);
    if (consoleErrors.length) console.log('CONSOLE_ERR_LIST:', consoleErrors);
    if (pageErrors.length) console.log('PAGE_ERR_LIST:', pageErrors);
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  server.kill('SIGTERM');
  process.exit(1);
});
