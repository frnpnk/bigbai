import { Simulation } from './engine/Simulation.js';
import { HouseRenderer } from './engine/HouseRenderer.js';
import { BODY_SHAPE_LIMITS } from './data/bodyShapeConfig.js';
import { CHARACTER_STYLE_LABELS, DEFAULT_CHARACTER_STYLE, BODY_SHAPE_DEFS, OUTFITS, OUTFIT_LABELS } from './engine/CharacterManager3D.js';
import { ROOMS } from './data/rooms.js';

const STORAGE_KEY = 'ai_big_brother_settings_v1';

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    mode: 'demo',
    apiKey: '',
    model: 'thedrummer/cydonia-24b-v4.1'
  };
}

function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

const settings = loadSettings();
const sim = new Simulation(settings);
let renderer = null;

let isPlaying = false;
let speed = 1;
const SPEEDS = [1, 2, 4];
let loopTimer = null;
let selectedHousemateId = 'elena';
let bodyShapePanelOpen = false;
let activeRoomFilter = 'all';
let activeCamMode = 'all';
let bannerTimeout = null;

// DOM refs
const elCanvasMount = document.getElementById('canvas-mount');
const elStageFrame = document.getElementById('stage-frame');
const elPhaseBadge = document.getElementById('phase-badge');
const elModeBadge = document.getElementById('ai-mode-badge');
const elCctvCamLabel = document.getElementById('cctv-cam-label');
const elCctvClock = document.getElementById('cctv-clock');
const elStageHint = document.getElementById('stage-hint');
const elNvIndicator = document.getElementById('nv-indicator');
const elMinimap = document.getElementById('minimap');
const elBanner = document.getElementById('broadcast-banner');
const elBannerTitle = document.getElementById('banner-title');
const elBannerSub = document.getElementById('banner-subtitle');
const elRoster = document.getElementById('roster-strip');
const elFeedList = document.getElementById('feed-list');
const elRoomFilter = document.getElementById('room-filter');
const elInspector = document.getElementById('inspector-content');
const elBroadcastInput = document.getElementById('broadcast-input');
const elToastContainer = document.getElementById('toast-container');

const btnPlay = document.getElementById('btn-play');
const btnSpeed = document.getElementById('btn-speed');
const btnStep = document.getElementById('btn-step');
const btnPhase = document.getElementById('btn-phase');
const btnConfessional = document.getElementById('btn-confessional');
const btnEviction = document.getElementById('btn-eviction');
const btnNightVision = document.getElementById('btn-nightvision');
const btnCrt = document.getElementById('btn-crt');
const btnPixelRes = document.getElementById('btn-pixel-res');
const btnCharStyle = document.getElementById('btn-char-style');
const btnShader = document.getElementById('btn-shader');
const btnSettings = document.getElementById('btn-settings');
const btnBroadcast = document.getElementById('btn-broadcast');

const tabFeed = document.getElementById('tab-feed');
const tabInspector = document.getElementById('tab-inspector');
const panelFeed = document.getElementById('panel-feed');
const panelInspector = document.getElementById('panel-inspector');

const modal = document.getElementById('settings-modal');
const inpApiKey = document.getElementById('openrouter-key');
const inpModel = document.getElementById('openrouter-model');


function showToast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  elToastContainer.appendChild(t);
  setTimeout(() => t.remove(), 4500);
}

function showBanner({ title, subtitle, tone }) {
  elBannerTitle.textContent = title;
  elBannerSub.textContent = subtitle;
  elBanner.className = `broadcast-banner ${tone || ''}`;
  if (bannerTimeout) clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => {
    elBanner.classList.add('hidden');
  }, 5000);
}

function setCameraMode(mode) {
  activeCamMode = mode || 'all';
  if (renderer) renderer.setCameraMode(activeCamMode);

  // Update cam bar buttons
  document.querySelectorAll('.cam-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cam === activeCamMode);
  });

  // Update CCTV HUD label & Mini-Map visibility
  if (activeCamMode === 'all') {
    elCctvCamLabel.textContent = 'LIVE · ALL CAMS · FULL HOUSE';
    elStageHint.textContent = 'Scroll: zoom · Right-drag / WASD: pan · Q/E: rotate · R: reset';
    elMinimap.classList.add('hidden');
  } else {
    const room = ROOMS[activeCamMode];
    elCctvCamLabel.textContent = `LIVE · ${room ? room.camLabel : activeCamMode.toUpperCase()}`;
    elStageHint.textContent = 'Scroll: zoom · Right-drag / WASD: pan · Q/E: rotate · R: reset';
    elMinimap.classList.remove('hidden');
  }

  renderMinimap();
}

function renderMinimap() {
  document.querySelectorAll('.mm-room').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cam === activeCamMode);
  });
  for (const roomId of Object.keys(ROOMS)) {
    const container = document.querySelector(`[data-dots="${roomId}"]`);
    if (!container) continue;
    container.innerHTML = '';
    const occupants = sim.getActiveHousemates().filter((h) => h.roomId === roomId);
    for (const h of occupants) {
      const dot = document.createElement('span');
      dot.className = 'mm-dot';
      dot.style.backgroundColor = h.accentColor;
      dot.title = h.name;
      container.appendChild(dot);
    }
  }
}

function updateHeader() {
  const phaseTimes = { Morning: '09:30', Afternoon: '14:15', Evening: '19:45', Night: '01:20' };
  const dayStr = String(sim.day).padStart(2, '0');
  elPhaseBadge.textContent = `DAY ${sim.day} · ${sim.phase.toUpperCase()}`;
  elCctvClock.textContent = `DAY ${dayStr} · ${phaseTimes[sim.phase] || '12:00'} · ${sim.phase.toUpperCase()}`;

  if (settings.mode === 'openrouter' && settings.apiKey) {
    elModeBadge.textContent = 'OPENROUTER LIVE';
    elModeBadge.classList.add('live');
  } else {
    elModeBadge.textContent = 'DEMO AI';
    elModeBadge.classList.remove('live');
  }
}

function renderRoster() {
  elRoster.innerHTML = '';
  for (const h of sim.housemates) {
    const card = document.createElement('div');
    card.className = `roster-card ${h.id === selectedHousemateId ? 'selected' : ''} ${h.evicted ? 'evicted' : ''}`;
    card.innerHTML = `
      <img class="roster-avatar" src="${renderer ? renderer.getPortraitUrl(h.id) : ''}" alt="${h.name}" />
      <div class="roster-info">
        <div class="roster-name">
          <span style="color:${h.accentColor}">●</span> ${h.name}
          ${h.evicted ? '<span class="evicted-pill">OUT</span>' : ''}
        </div>
        <div class="roster-room">${h.evicted ? 'Evicted' : ROOMS[h.roomId]?.shortName || h.roomId}</div>
      </div>
      ${!h.evicted ? '<button class="roster-cam-btn" title="Jump to room CCTV cam">🎥</button>' : ''}
    `;
    card.addEventListener('click', (e) => {
      if (e.target.classList.contains('roster-cam-btn')) {
        e.stopPropagation();
        selectHousemate(h.id, false);
        setCameraMode(h.roomId);
        return;
      }
      selectHousemate(h.id, true);
      if (activeCamMode !== 'all' && !h.evicted) {
        setCameraMode(h.roomId);
      }
    });
    elRoster.appendChild(card);
  }
}

function renderFeed() {
  elFeedList.innerHTML = '';
  const items = activeRoomFilter === 'all'
    ? sim.feed
    : sim.feed.filter((f) => f.roomId === activeRoomFilter || f.category === 'broadcast' || f.category === 'eviction');

  for (const item of items.slice(0, 60)) {
    const div = document.createElement('div');
    div.className = `feed-item cat-${item.category || 'dialogue'}`;
    const roomName = ROOMS[item.roomId]?.name || 'House';
    div.innerHTML = `
      <div class="feed-meta">
        <span class="feed-speaker" style="color:${item.accentColor || '#fff'}">${escapeHtml(item.speakerName)}</span>
        <span class="feed-tag">${escapeHtml(item.actionLabel || 'LIVE')} · ${item.timeLabel}</span>
      </div>
      <div class="feed-text">${escapeHtml(item.text)}</div>
      <div class="feed-room">📍 ${escapeHtml(roomName)}${item.targetName ? ` · with ${escapeHtml(item.targetName)}` : ''}</div>
    `;
    if (item.speakerId) {
      div.style.cursor = 'pointer';
      div.addEventListener('click', () => selectHousemate(item.speakerId, true));
    }
    elFeedList.appendChild(div);
  }
}

function renderInspector() {
  const h = sim.getHousemate(selectedHousemateId);
  if (!h) return;

  const portraitUrl = renderer ? renderer.getPortraitUrl(h.id) : '';
  const roomName = ROOMS[h.roomId]?.name || h.roomId;

  const relHtml = sim.housemates
    .filter((o) => o.id !== h.id)
    .map((o) => {
      const r = h.relationships[o.id] || { trust: 50, attraction: 20, rivalry: 20 };
      return `
        <div class="rel-row">
          <div class="rel-name" style="color:${o.accentColor}">${o.name} ${o.evicted ? '(Evicted)' : ''}</div>
          <div class="rel-pills">
            <span class="rel-pill" style="color:#4ade80">Trust ${Math.round(r.trust)}</span>
            <span class="rel-pill" style="color:#fb7185">Attract ${Math.round(r.attraction)}</span>
            <span class="rel-pill" style="color:#f59e0b">Rivalry ${Math.round(r.rivalry)}</span>
          </div>
        </div>
      `;
    })
    .join('');

  const memHtml = [...h.memories]
    .reverse()
    .slice(0, 15)
    .map(
      (m) => `
      <div class="mem-item mem-${m.type || 'room'}">
        <div class="mem-time">DAY ${m.day} · ${m.phase.toUpperCase()} · ${(m.type || 'room').toUpperCase()}</div>
        <div>${escapeHtml(m.summary)}</div>
      </div>
    `
    )
    .join('');


  const isBlockyStyle = renderer?.characterStyle === 'blocky';
  const curShape = renderer?.getBodyShape(h.id) || { chest_size: 0, hips_size: 0, waist: 0, build: 0, height: 1.0 };
  const formatShapeVal = (key, val) => (key === 'height'
    ? `${Math.round(val * 100)}%`
    : `${val >= 0 ? '+' : ''}${Math.round(val * 100)}%`);
  const shapeStyle = BODY_SHAPE_LIMITS[renderer?.characterStyle] ? renderer.characterStyle : DEFAULT_CHARACTER_STYLE;
  const shapeSlidersHtml = BODY_SHAPE_DEFS.map((d) => {
    const limits = BODY_SHAPE_LIMITS[shapeStyle][d.key];
    const val = curShape[d.key] ?? d.defaultValue;
    return `
      <div class="shape-row">
        <label class="shape-label" for="shape-${d.key}">${d.label}</label>
        <input
          id="shape-${d.key}"
          class="shape-slider"
          type="range"
          min="${limits.min}"
          max="${limits.max}"
          step="${d.step}"
          value="${val}"
          data-shape-key="${d.key}"
        />
        <span class="shape-val" data-shape-val="${d.key}">${formatShapeVal(d.key, val)}</span>
      </div>
    `;
  }).join('');

  elInspector.innerHTML = `
    <div class="insp-header">
      <img class="insp-avatar" src="${portraitUrl}" alt="${h.name}" />
      <div>
        <div class="insp-title" style="color:${h.accentColor}">${h.name}, ${h.age} ${h.evicted ? '· EVICTED' : ''}</div>
        <div class="insp-sub">${h.archetype} · 📍 ${roomName} · Action: ${h.currentAction}</div>
        <div class="insp-sub" style="margin-top:4px;color:#cbd5e1">${escapeHtml(h.bio)}</div>
      </div>
    </div>

    <div class="thought-card">
      <div class="thought-label">💭 HIDDEN THOUGHT (PRIVATE)</div>
      <div class="thought-text">"${escapeHtml(h.currentThought)}"</div>
    </div>

    <details class="insp-section body-shape-section" id="body-shape-details" ${bodyShapePanelOpen ? 'open' : ''}>
      <summary class="shape-summary">
        <span>Body Shape</span>
        <button type="button" class="shape-reset-btn" id="btn-reset-body-shape">Reset</button>
      </summary>
      <div class="shape-body">
        ${shapeSlidersHtml}
        <div class="outfit-block">
          <div class="outfit-head">
            <span>Outfit</span>
            <button type="button" class="shape-reset-btn" id="btn-reset-outfit" ${isBlockyStyle ? 'disabled' : ''}>Reset</button>
          </div>
          ${isBlockyStyle ? '<div class="shape-note">Outfits apply to PS1 and Realistic. Blocky keeps its everyday look.</div>' : ''}
          <div class="outfit-options" role="group" aria-label="Outfit">
            ${OUTFITS.map((id) => `<button type="button" class="outfit-btn${(renderer?.getOutfit(h.id) || 'everyday') === id ? ' active' : ''}" data-outfit="${id}" ${isBlockyStyle ? 'disabled' : ''}>${OUTFIT_LABELS[id]}</button>`).join('')}
          </div>
        </div>
      </div>
    </details>

    <div class="insp-section">
      <h4>Hidden Agenda &amp; Flaw</h4>
      <div style="font-size:11px;color:#e2e8f0;line-height:1.4;margin-bottom:5px"><strong>Agenda:</strong> ${escapeHtml(h.hiddenAgenda)}</div>
      <div style="font-size:11px;color:#fca5a5;line-height:1.4"><strong>Flaw:</strong> ${escapeHtml(h.flaw)}</div>
    </div>

    <div class="insp-section">
      <h4>Live Needs</h4>
      ${renderBar('Energy', h.needs.energy, '#38bdf8')}
      ${renderBar('Hunger', h.needs.hunger, '#f59e0b')}
      ${renderBar('Mood', h.needs.mood, '#4ade80')}
    </div>


    <div class="insp-section">
      <h4>Directional Relationships</h4>
      ${relHtml}
    </div>

    <div class="insp-section">
      <h4>Private Memory Log (${h.memories.length} room-scoped events)</h4>
      <div class="mem-list">${memHtml}</div>
    </div>
  `;

  const detailsEl = elInspector.querySelector('#body-shape-details');
  if (detailsEl) {
    detailsEl.addEventListener('toggle', () => {
      bodyShapePanelOpen = detailsEl.open;
    });
  }
  elInspector.querySelectorAll('.shape-slider').forEach((input) => {
    input.addEventListener('input', (e) => {
      if (!renderer) return;
      const key = e.target.dataset.shapeKey;
      const val = parseFloat(e.target.value);
      const updated = renderer.setBodyShape(h.id, { [key]: val }, true);
      const valEl = elInspector.querySelector(`[data-shape-val="${key}"]`);
      if (valEl && updated) valEl.textContent = formatShapeVal(key, updated[key]);
    });
  });
  elInspector.querySelectorAll('.outfit-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!renderer || renderer.characterStyle === 'blocky') return;
      renderer.setOutfit(h.id, btn.dataset.outfit, true);
      elInspector.querySelectorAll('.outfit-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.outfit === renderer.getOutfit(h.id));
      });
    });
  });
  const outfitResetBtn = elInspector.querySelector('#btn-reset-outfit');
  if (outfitResetBtn) {
    outfitResetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!renderer) return;
      renderer.resetOutfit(h.id, true);
      elInspector.querySelectorAll('.outfit-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.outfit === 'everyday');
      });
    });
  }

  const resetBtn = elInspector.querySelector('#btn-reset-body-shape');
  if (resetBtn) {
    resetBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!renderer) return;
      const def = renderer.resetBodyShape(h.id, true);
      if (def) {
        BODY_SHAPE_DEFS.forEach((d) => {
          const inp = elInspector.querySelector(`[data-shape-key="${d.key}"]`);
          const valEl = elInspector.querySelector(`[data-shape-val="${d.key}"]`);
          if (inp) inp.value = String(def[d.key]);
          if (valEl) valEl.textContent = formatShapeVal(d.key, def[d.key]);
        });
      }
    });
  }
}

function renderBar(label, val, color) {
  const v = Math.round(val);
  return `
    <div class="bar-row">
      <span class="bar-label">${label}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${v}%;background:${color}"></div></div>
      <span class="bar-val">${v}</span>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function selectHousemate(id, switchToInspector = false) {
  selectedHousemateId = id;
  if (renderer) renderer.setSelected(id);
  renderRoster();
  renderInspector();
  if (switchToInspector) {
    setActiveTab('inspector');
  }
}

function setActiveTab(tab) {
  const isFeed = tab === 'feed';
  tabFeed.classList.toggle('active', isFeed);
  tabInspector.classList.toggle('active', !isFeed);
  panelFeed.classList.toggle('active', isFeed);
  panelInspector.classList.toggle('active', !isFeed);
}

function scheduleNextTick() {
  if (loopTimer) clearTimeout(loopTimer);
  if (!isPlaying) return;
  const delay = Math.round(3400 / speed);
  loopTimer = setTimeout(async () => {
    if (!isPlaying) return;
    await sim.stepTurn();
    scheduleNextTick();
  }, delay);
}

function setPlaying(play) {
  isPlaying = play;
  btnPlay.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
  btnPlay.classList.toggle('active', isPlaying);
  if (isPlaying) {
    scheduleNextTick();
  } else if (loopTimer) {
    clearTimeout(loopTimer);
    loopTimer = null;
  }
}

function setNightVisionUI(on) {
  if (renderer) renderer.setNightVision(on);
  btnNightVision.classList.toggle('active', on);
  elNvIndicator.classList.toggle('hidden', !on);
}

// Wire simulation events
sim.on((event, payload) => {
  if (event === 'agentAction' && renderer) {
    renderer.moveAndAct(payload);
    renderMinimap();
  } else if (event === 'phaseChange') {
    if (renderer) renderer.setPhase(payload.phase);
    if (payload.phase === 'Night') setNightVisionUI(true);
    if (payload.phase === 'Morning') setNightVisionUI(false);
    updateHeader();
  } else if (event === 'eviction' && renderer) {
    renderer.markEvicted(payload.evicted.id);
    renderMinimap();
  } else if (event === 'banner') {
    showBanner(payload);
  } else if (event === 'toast') {
    showToast(payload);
  } else if (event === 'feed' || event === 'stateChange') {
    updateHeader();
    renderRoster();
    renderFeed();
    renderInspector();
    renderMinimap();
  }
});

// Camera switcher buttons & Mini-Map buttons
document.querySelectorAll('.cam-btn').forEach((btn) => {
  btn.addEventListener('click', () => setCameraMode(btn.dataset.cam));
});
document.querySelectorAll('.mm-room').forEach((btn) => {
  btn.addEventListener('click', () => setCameraMode(btn.dataset.cam));
});
document.getElementById('minimap-all-btn').addEventListener('click', () => setCameraMode('all'));
document.getElementById('btn-reset-view').addEventListener('click', () => {
  if (renderer) renderer.setCameraMode(renderer.cameraMode);
});
document.getElementById('btn-rotate-left').addEventListener('click', () => renderer?.cameraControls?.rotateStep(-1));
document.getElementById('btn-rotate-right').addEventListener('click', () => renderer?.cameraControls?.rotateStep(1));

// UI controls
btnPlay.addEventListener('click', () => setPlaying(!isPlaying));
btnSpeed.addEventListener('click', () => {
  const nextIdx = (SPEEDS.indexOf(speed) + 1) % SPEEDS.length;
  speed = SPEEDS[nextIdx];
  btnSpeed.textContent = `${speed}x`;
  if (renderer) renderer.setSpeed(speed);
});
btnStep.addEventListener('click', () => sim.stepTurn());
btnPhase.addEventListener('click', () => sim.nextPhase());
btnConfessional.addEventListener('click', () => sim.triggerConfessional(selectedHousemateId));
btnEviction.addEventListener('click', () => sim.triggerEviction());

btnNightVision.addEventListener('click', () => {
  const next = !renderer?.nightVision;
  setNightVisionUI(next);
});

btnCrt.addEventListener('click', () => {
  const on = elStageFrame.classList.toggle('crt-on');
  btnCrt.classList.toggle('active', on);
});

btnBroadcast.addEventListener('click', () => {
  const text = elBroadcastInput.value.trim();
  if (!text) return;
  sim.broadcastTwist(text);
  elBroadcastInput.value = '';
});
elBroadcastInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') btnBroadcast.click();
});
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    sim.broadcastTwist(chip.dataset.twist);
  });
});

tabFeed.addEventListener('click', () => setActiveTab('feed'));
tabInspector.addEventListener('click', () => setActiveTab('inspector'));
elRoomFilter.addEventListener('change', () => {
  activeRoomFilter = elRoomFilter.value;
  renderFeed();
});

// Settings modal
function openSettings() {
  document.querySelectorAll('input[name="ai-mode"]').forEach((r) => {
    r.checked = r.value === settings.mode;
  });
  inpApiKey.value = settings.apiKey || '';
  inpModel.value = settings.model || 'thedrummer/cydonia-24b-v4.1';
  modal.classList.remove('hidden');
}

function closeSettings() { modal.classList.add('hidden'); }

btnSettings.addEventListener('click', openSettings);
document.getElementById('btn-close-settings').addEventListener('click', closeSettings);
document.getElementById('btn-cancel-settings').addEventListener('click', closeSettings);
document.getElementById('btn-save-settings').addEventListener('click', () => {
  const checked = document.querySelector('input[name="ai-mode"]:checked');
  settings.mode = checked ? checked.value : 'demo';
  settings.apiKey = inpApiKey.value.trim();
  settings.model = inpModel.value.trim() || 'thedrummer/cydonia-24b-v4.1';
  saveSettings(settings);
  updateHeader();
  closeSettings();
  showToast(
    settings.mode === 'openrouter'
      ? `Switched to OpenRouter (${settings.model})`
      : 'Switched to Offline Demo AI'
  );
});
document.getElementById('btn-reset-sim').addEventListener('click', () => {
  setPlaying(false);
  sim.reset();
  if (renderer) {
    renderer.setupHousemates(sim.housemates);
    renderer.setPhase(sim.phase);
    setNightVisionUI(false);
    renderer.setSelected('elena');
  }
  selectedHousemateId = 'elena';
  setCameraMode('all');
  updateHeader();
  renderRoster();
  renderFeed();
  renderInspector();
  closeSettings();
  showToast('Season reset to Day 1 Morning.');
});

// Pixel-art shader toggle
let rendererReady = false;

function updateShaderUI() {
  const on = renderer.shaderEnabled;
  btnShader.textContent = on ? 'Shader: ON' : 'Shader: OFF';
  btnShader.classList.toggle('active', on);
  btnShader.setAttribute('aria-pressed', String(on));
  btnPixelRes.disabled = !on;
  btnPixelRes.title = on
    ? 'Cycle 3D pixel-art render resolution (320×180 / 400×225 / 480×270)'
    : 'Turn the pixel-art shader on to change pixel resolution';
}

function updateCharStyleUI() {
  if (!renderer) return;
  const label = CHARACTER_STYLE_LABELS[renderer.characterStyle] || renderer.characterStyle;
  btnCharStyle.textContent = `Chars: ${label}`;
}

let charStyleBusy = false;
btnCharStyle.addEventListener('click', async () => {
  if (!rendererReady || !renderer || charStyleBusy) return;
  charStyleBusy = true;
  btnCharStyle.disabled = true;
  try {
    const style = await renderer.cycleCharacterStyle();
    updateCharStyleUI();
    renderInspector();
    showToast(`Character style: ${CHARACTER_STYLE_LABELS[style] || style}`);
  } finally {
    charStyleBusy = false;
    btnCharStyle.disabled = false;
  }
});

btnShader.addEventListener('click', () => {
  if (!rendererReady || !renderer) return;
  renderer.setShaderEnabled(!renderer.shaderEnabled);
  updateShaderUI();
});

// Pixel Resolution Preset Toggle
btnPixelRes.addEventListener('click', () => {
  if (!renderer || !renderer.shaderEnabled) return;
  const preset = renderer.cyclePixelPreset();
  btnPixelRes.textContent = `PX: ${preset.label}`;
  showToast(`3D Pixel resolution set to ${preset.label}`);
});

// Expose debug/inspection handle
window.__bb3d = {
  sim,
  get renderer() { return renderer; },
  setCameraMode,
  setNightVisionUI,
  async setCharacterStyle(style) {
    if (!renderer) return null;
    const applied = await renderer.setCharacterStyle(style);
    updateCharStyleUI();
    renderInspector();
    return applied;
  },
  setBodyShape(housemateId, patch, persist = true) {
    const res = renderer ? renderer.setBodyShape(housemateId, patch, persist) : null;
    if (housemateId === selectedHousemateId) renderInspector();
    return res;
  },
  setOutfit(housemateId, outfit, persist = true) {
    const res = renderer ? renderer.setOutfit(housemateId, outfit, persist) : null;
    if (housemateId === selectedHousemateId) renderInspector();
    return res;
  },
  resetOutfit(housemateId, persist = true) {
    const res = renderer ? renderer.resetOutfit(housemateId, persist) : null;
    if (housemateId === selectedHousemateId) renderInspector();
    return res;
  },
  resetBodyShape(housemateId, persist = true) {
    const res = renderer ? renderer.resetBodyShape(housemateId, persist) : null;
    if (housemateId === selectedHousemateId) renderInspector();
    return res;
  },
  setBodyShapePanelOpen(open) {
    bodyShapePanelOpen = Boolean(open);
    renderInspector();
  },
  selectHousemate
};

// Boot application
async function boot() {
  renderer = new HouseRenderer(
    elCanvasMount,
    (id) => selectHousemate(id, true),
    (roomId) => setCameraMode(roomId)
  );
  await renderer.init(sim.housemates);
  rendererReady = true;
  btnCharStyle.disabled = false;
  btnShader.disabled = false;
  updateCharStyleUI();
  updateShaderUI();
  renderer.setSelected(selectedHousemateId);
  updateHeader();
  renderRoster();
  renderFeed();
  renderInspector();
  renderMinimap();

  setTimeout(() => {
    sim.stepTurn();
    setPlaying(true);
  }, 600);
}

boot().catch((err) => {
  console.error('Boot error:', err);
  showToast('Error initializing house renderer: ' + err.message);
});
