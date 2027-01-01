import { Simulation } from './engine/Simulation.js';
import { HouseRenderer } from './engine/HouseRenderer.js';
import { sliceStripFromUrl } from './engine/CustomSpriteLoader.js';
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
const btnSpriteTest = document.getElementById('btn-sprite-test');
const btnSettings = document.getElementById('btn-settings');
const btnBroadcast = document.getElementById('btn-broadcast');

const tabFeed = document.getElementById('tab-feed');
const tabInspector = document.getElementById('tab-inspector');
const panelFeed = document.getElementById('panel-feed');
const panelInspector = document.getElementById('panel-inspector');

const modal = document.getElementById('settings-modal');
const inpApiKey = document.getElementById('openrouter-key');
const inpModel = document.getElementById('openrouter-model');

const spriteModal = document.getElementById('sprite-modal');
const selSpriteHm = document.getElementById('sprite-housemate');
const selSpriteAction = document.getElementById('sprite-action');
const inpSpriteFps = document.getElementById('sprite-fps');
const inpSpriteAnchorY = document.getElementById('sprite-anchor-y');
const inpSpriteFile = document.getElementById('sprite-file');
const elSpriteStatus = document.getElementById('sprite-status');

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
    elStageHint.textContent = 'CLICK ANY ROOM LABEL FOR CLOSE-UP CCTV · CLICK ANY HOUSEMATE TO INSPECT';
    elMinimap.classList.add('hidden');
  } else {
    const room = ROOMS[activeCamMode];
    elCctvCamLabel.textContent = `LIVE · ${room ? room.camLabel : activeCamMode.toUpperCase()}`;
    elStageHint.textContent = '256PX STUDIO CAM · USE MINI-MAP TO JUMP ROOMS';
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
  const customSummary = renderer ? renderer.getCustomSpriteSummary() : {};
  const customClips = customSummary[h.id];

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

  elInspector.innerHTML = `
    <div class="insp-header">
      <img class="insp-avatar" src="${portraitUrl}" alt="${h.name}" />
      <div>
        <div class="insp-title" style="color:${h.accentColor}">${h.name}, ${h.age} ${h.evicted ? '· EVICTED' : ''}</div>
        <div class="insp-sub">${h.archetype} · 📍 ${roomName} · Action: ${h.currentAction}</div>
        ${customClips ? `<div class="insp-sub" style="color:#fde047">🖼 Custom 256px PNG: ${customClips.join(', ')}</div>` : ''}
        <div class="insp-sub" style="margin-top:4px;color:#cbd5e1">${escapeHtml(h.bio)}</div>
      </div>
    </div>

    <div class="thought-card">
      <div class="thought-label">💭 HIDDEN THOUGHT (PRIVATE)</div>
      <div class="thought-text">"${escapeHtml(h.currentThought)}"</div>
    </div>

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

// Custom 256x256 Sprite Loader Modal
function openSpriteModal() {
  const summary = renderer ? renderer.getCustomSpriteSummary() : {};
  const lines = Object.entries(summary).map(([id, acts]) => `${id}: [${acts.join(', ')}]`);
  elSpriteStatus.textContent = lines.length
    ? 'Active custom 256px sprites → ' + lines.join(' · ')
    : 'No custom PNG strips loaded yet.';
  spriteModal.classList.remove('hidden');
}
function closeSpriteModal() { spriteModal.classList.add('hidden'); }

btnSpriteTest.addEventListener('click', openSpriteModal);
document.getElementById('btn-close-sprite').addEventListener('click', closeSpriteModal);
document.getElementById('btn-cancel-sprite').addEventListener('click', closeSpriteModal);
document.getElementById('btn-apply-sprite').addEventListener('click', async () => {
  const file = inpSpriteFile.files?.[0];
  const hmId = selSpriteHm.value;
  const actionKey = selSpriteAction.value;
  const fps = Math.max(1, Number(inpSpriteFps.value) || 6);
  const anchorY = Math.min(1, Math.max(0.5, Number(inpSpriteAnchorY.value) || 0.92));

  if (!file) {
    showToast('Select a horizontal PNG sprite strip first.');
    return;
  }

  try {
    const url = URL.createObjectURL(file);
    const strip = await sliceStripFromUrl(url, { fps });
    if (strip.textures.length === 0) throw new Error('No frames detected in PNG.');
    renderer.setCustomSpriteStrip(hmId, actionKey, strip, anchorY);
    const hm = sim.getHousemate(hmId);
    closeSpriteModal();
    selectHousemate(hmId, false);
    if (hm && !hm.evicted) setCameraMode(hm.roomId);
    renderInspector();
    showToast(`Loaded ${strip.frames}-frame (${strip.frameWidth}×${strip.frameHeight}) ${actionKey} strip for ${hm?.name || hmId}!`);
  } catch (err) {
    showToast('Sprite load failed: ' + err.message);
  }
});

// Boot application
async function boot() {
  renderer = new HouseRenderer(
    elCanvasMount,
    (id) => selectHousemate(id, true),
    (roomId) => setCameraMode(roomId)
  );
  await renderer.init(sim.housemates);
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
