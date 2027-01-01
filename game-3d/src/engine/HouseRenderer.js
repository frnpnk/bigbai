import * as THREE from 'three';
import gsap from 'gsap';
import { ROOMS, ROOM_LIST, tileToWorld, buildWaypoints } from '../data/rooms.js';
import { PixelShaderPipeline, PIXEL_PRESETS } from './PixelShaderPipeline.js';
import { buildHouse3D, tileTo3D, world2DTo3D, WALL_HEIGHT, LOW_WALL_HEIGHT } from './HouseBuilder3D.js';
import { CameraControls3D, cameraOffset, normalizeYaw } from './CameraControls3D.js';
import { CharacterManager3D, CHARACTER_STYLES, DEFAULT_CHARACTER_STYLE, PS1_SNAP_UNIFORM } from './CharacterManager3D.js';
import { ShaderMaterialSwitcher } from './ShaderMaterialSwitcher.js';

const ISO_OFFSET = new THREE.Vector3(24, 23, 24);
const SHADER_STORAGE_KEY = 'ai_big_brother_3d_shader_v1';
const CHAR_STYLE_STORAGE_KEY = 'ai_big_brother_3d_char_style_v1';

function loadCharStylePreference() {
  try {
    const saved = localStorage.getItem(CHAR_STYLE_STORAGE_KEY);
    return CHARACTER_STYLES.includes(saved) ? saved : DEFAULT_CHARACTER_STYLE;
  } catch {
    return DEFAULT_CHARACTER_STYLE;
  }
}

function loadShaderPreference() {
  try {
    return localStorage.getItem(SHADER_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

const EMOTE_EMOJI = {
  chat: '💬',
  whisper: '🤫',
  argue: '💢',
  flirt: '💘',
  hug: '🤗',
  cook: '🍳',
  eat: '🍽️',
  sleep: '💤',
  sit: '🛋️',
  confess: '🎙️',
  interact: '✨',
  idle: '👀'
};

/**
 * Compute camera framing presets (target + orthographic half-height) for ALL CAMS & CAM 01-07.
 */
function buildCameraPresets() {
  const presets = {
    all: {
      target: new THREE.Vector3(5.4, 0.4, 0.8),
      viewSize: 16.8
    }
  };

  const roomZooms = {
    living_room: 5.5,
    kitchen: 5.4,
    diary_room: 4.5,
    hallway: 6.4,
    bedroom: 6.2,
    garden: 6.4,
    games_room: 6.8
  };

  for (const room of ROOM_LIST) {
    const b = room.bounds;
    const c = tileTo3D(b.x + b.w / 2, b.y + b.h / 2);
    presets[room.id] = {
      target: new THREE.Vector3(c.x, 0.65, c.z),
      viewSize: roomZooms[room.id] || 5.8
    };
  }
  return presets;
}

export class HouseRenderer {
  constructor(mountEl, onSelectHousemate, onSelectRoom) {
    this.mountEl = mountEl;
    this.onSelectHousemate = onSelectHousemate;
    this.onSelectRoom = onSelectRoom;

    this.cameraMode = 'all';
    this.phase = 'Morning';
    this.nightVision = false;
    this.speedMult = 1;
    this.selectedId = null;

    this.pixelPresetIndex = 1; // 400x225 default
    this.shaderEnabled = true;
    this.pixelRenderer = null;
    this.smoothRenderer = null;
    this.materialSwitcher = new ShaderMaterialSwitcher();
    this.cameraPresets = buildCameraPresets();

    // Smooth camera state animated by GSAP
    this.camState = {
      tx: 5.4,
      ty: 0.4,
      tz: 0.8,
      viewSize: 16.8,
      yaw: 0
    };
    this._camOffset = ISO_OFFSET.clone();
    this.cameraControls = null;
    this.camTween = null;

    // Overlay DOM state (captions, emotes, room labels)
    this.overlayLayer = null;
    this.roomLabelEls = new Map();
    this.captionMap = new Map(); // housemateId -> { el, timeout }
    this.emoteMap = new Map();   // housemateId -> { el, timeout }

    // FPS tracking
    this.fps = 60;
    this._fpsFrames = 0;
    this._fpsLast = performance.now();

    this._rafId = null;
    this._clock = new THREE.Clock();
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2();
    this._tmpVec = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._snappedTarget = new THREE.Vector3();
  }

  async init(housemates) {
    this.mountEl.innerHTML = '';

    // 1. WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = false; // Crisp 3-band toon lighting + contact shadows
    this.renderer.domElement.className = 'three-pixel-canvas';
    this.mountEl.appendChild(this.renderer.domElement);
    this.pixelRenderer = this.renderer;

    // 2. HTML overlay layer for projected captions, emotes, and clickable room labels
    this.overlayLayer = document.createElement('div');
    this.overlayLayer.className = 'overlay-3d-layer';
    this.mountEl.appendChild(this.overlayLayer);

    // 3. Scene & Orthographic Isometric Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#121624');

    const w = this.mountEl.clientWidth || 960;
    const h = this.mountEl.clientHeight || 540;
    const aspect = w / h;
    this.camera = new THREE.OrthographicCamera(
      -this.camState.viewSize * aspect,
      this.camState.viewSize * aspect,
      this.camState.viewSize,
      -this.camState.viewSize,
      0.1,
      140
    );

    // 4. Pixel-art low-res render pipeline (3-band toon + 1px depth/normal outlines + night-vision)
    this.pipeline = new PixelShaderPipeline(this.renderer, PIXEL_PRESETS[this.pixelPresetIndex]);

    // 5. Lights (warm day, amber evening, cool night, plus Diary Room spotlight)
    this.hemiLight = new THREE.HemisphereLight('#fff4e0', '#38415e', 0.95);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff3d6', 1.55);
    this.keyLight.position.set(16, 26, 12);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight('#93c5fd', 0.42);
    this.fillLight.position.set(-14, 12, -10);
    this.scene.add(this.fillLight);

    // 6. Build 3D Multi-Room House
    const built = buildHouse3D(housemates);
    this.houseRoot = built.root;
    this.dynamicHandles = built.dynamicHandles;
    this.scene.add(this.houseRoot);

    // 7. Load 3D Blender Housemates (GLB + 11 animation clips each)
    this.characterStyle = loadCharStylePreference();
    this.charManager = new CharacterManager3D(this.scene, this.characterStyle);
    await this.setupHousemates(housemates);

    // 8. Room floating labels (clickable in Overview mode)
    this._createRoomLabels();

    // 9. Resize & Click Raycast listeners
    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);
    // The stage can change size after startup without a window resize event.
    if (window.ResizeObserver) {
      this._resizeObserver = new ResizeObserver(() => {
        if (this.shaderEnabled) return;
        const c = this.renderer.domElement;
        const ratio = window.devicePixelRatio || 1;
        const w = Math.max(320, this.mountEl.clientWidth || 960);
        const h = Math.max(180, this.mountEl.clientHeight || 540);
        if (c.width !== Math.floor(w * ratio) || c.height !== Math.floor(h * ratio)) {
          this._handleResize();
        }
      });
      this._resizeObserver.observe(this.mountEl);
    }
    this._handleResize();

    this.cameraControls = new CameraControls3D(this, ISO_OFFSET, (x, y) => this._pickHousemate(x, y));

    this.updateLighting();
    if (!loadShaderPreference()) this.setShaderEnabled(false, false);
    this._updateCameraImmediate();

    // 10. Start render loop
    this._clock.start();
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      this._frame();
    };
    tick();
  }

  _createRoomLabels() {
    this.roomLabelEls.clear();
    for (const room of ROOM_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'room-label-3d';
      btn.textContent = room.shortName.toUpperCase();
      btn.style.borderColor = room.color;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.onSelectRoom) this.onSelectRoom(room.id);
      });
      this.overlayLayer.appendChild(btn);
      const b = room.bounds;
      const c = room.id === 'games_room' ? tileTo3D(b.x + b.w / 2, b.y + b.h / 2) : tileTo3D(b.x + b.w / 2, b.y + 1.4);
      this.roomLabelEls.set(room.id, {
        el: btn,
        worldPos: new THREE.Vector3(c.x, 2.75, c.z)
      });
    }
  }

  setShaderEnabled(enabled, persist = true) {
    enabled = Boolean(enabled);
    if (!this.pixelRenderer || !this.scene) return this.shaderEnabled;

    if (!enabled && !this.smoothRenderer) {
      try {
        // Antialiasing can only be chosen when a WebGL context is created.
        // Keep a separate, reusable context so the original pixel mode stays unchanged.
        const smooth = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true
        });
        smooth.outputColorSpace = THREE.SRGBColorSpace;
        smooth.toneMapping = THREE.NoToneMapping;
        smooth.shadowMap.enabled = false;
        smooth.domElement.className = 'three-pixel-canvas three-smooth-canvas';
        smooth.domElement.style.display = 'none';
        this.mountEl.insertBefore(smooth.domElement, this.overlayLayer);
        this.smoothRenderer = smooth;
      } catch (err) {
        console.warn('Antialiased renderer unavailable; using the existing canvas.', err);
      }
    }

    this.shaderEnabled = enabled;
    this.materialSwitcher.apply(this.scene, enabled);
    this.renderer = !enabled && this.smoothRenderer ? this.smoothRenderer : this.pixelRenderer;

    if (this.smoothRenderer) {
      this.pixelRenderer.domElement.style.display = this.renderer === this.pixelRenderer ? 'block' : 'none';
      this.smoothRenderer.domElement.style.display = this.renderer === this.smoothRenderer ? 'block' : 'none';
    }
    if (!this.smoothRenderer) {
      this.pixelRenderer.domElement.classList.toggle('three-smooth-canvas', !enabled);
    }

    this._updateDirectCanvasFilter();
    this._handleResize();
    this._updateCameraImmediate();

    if (persist) {
      try {
        localStorage.setItem(SHADER_STORAGE_KEY, enabled ? 'on' : 'off');
      } catch {}
    }
    return this.shaderEnabled;
  }

  async setCharacterStyle(style, persist = true) {
    if (!this.charManager || !CHARACTER_STYLES.includes(style)) return this.characterStyle;
    const applied = await this.charManager.setStyle(style, (oldModel) => {
      this.materialSwitcher.forgetSubtree(oldModel);
    });
    this.characterStyle = applied;
    if (!this.shaderEnabled) {
      this.materialSwitcher.apply(this.scene, false);
    }
    if (persist) {
      try {
        localStorage.setItem(CHAR_STYLE_STORAGE_KEY, applied);
      } catch {}
    }
    return applied;
  }

  async cycleCharacterStyle() {
    const idx = CHARACTER_STYLES.indexOf(this.characterStyle);
    const next = CHARACTER_STYLES[(idx + 1) % CHARACTER_STYLES.length];
    return this.setCharacterStyle(next, true);
  }

  getBodyShape(housemateId) {
    return this.charManager ? this.charManager.getBodyShape(housemateId) : null;
  }

  setBodyShape(housemateId, patch, persist = true) {
    return this.charManager ? this.charManager.setBodyShape(housemateId, patch, persist) : null;
  }

  resetBodyShape(housemateId, persist = true) {
    return this.charManager ? this.charManager.resetBodyShape(housemateId, persist) : null;
  }

  getOutfit(housemateId) {
    return this.charManager ? this.charManager.getOutfit(housemateId) : 'everyday';
  }

  setOutfit(housemateId, outfit, persist = true) {
    return this.charManager ? this.charManager.setOutfit(housemateId, outfit, persist) : null;
  }

  resetOutfit(housemateId, persist = true) {
    return this.charManager ? this.charManager.resetOutfit(housemateId, persist) : null;
  }

  setPs1VertexSnap(enabled) {
    PS1_SNAP_UNIFORM.value = enabled ? 1.0 : 0.0;
  }

  _updateDirectCanvasFilter() {
    for (const r of [this.pixelRenderer, this.smoothRenderer]) {
      if (!r) continue;
      r.domElement.classList.toggle('direct-night-vision', !this.shaderEnabled && this.nightVision);
    }
  }

  _handleResize() {
    const w = Math.max(320, this.mountEl.clientWidth || 960);
    const h = Math.max(180, this.mountEl.clientHeight || 540);
    if (!this.shaderEnabled) {
      this.renderer.setPixelRatio(window.devicePixelRatio || 1);
      this.renderer.setSize(w, h, false);
      this._applyCameraFrustum();
      return;
    }
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);

    // Keep low-res render target aspect ratio matched to canvas height
    const preset = PIXEL_PRESETS[this.pixelPresetIndex];
    const targetH = preset.height;
    const targetW = Math.max(160, Math.round(targetH * (w / h)));
    this.pipeline.setResolution(targetW, targetH);

    this._applyCameraFrustum();
  }

  _applyCameraFrustum() {
    const w = this.mountEl.clientWidth || 960;
    const h = this.mountEl.clientHeight || 540;
    const aspect = w / h;
    const vs = this.camState.viewSize;
    this.camera.left = -vs * aspect;
    this.camera.right = vs * aspect;
    this.camera.top = vs;
    this.camera.bottom = -vs;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Snap camera position to the low-res pixel grid along the camera's local right & up axes
   * so moving or resting isometric cameras never shimmer along pixel edges.
   */
  _updateCameraImmediate() {
    this._applyCameraFrustum();

    // Base unsnapped look-at; orbit around the focus point at a fixed isometric tilt.
    cameraOffset(ISO_OFFSET, this.camState.yaw || 0, this._camOffset);
    this._snappedTarget.set(this.camState.tx, this.camState.ty, this.camState.tz);
    this.camera.position.copy(this._snappedTarget).add(this._camOffset);
    this.camera.lookAt(this._snappedTarget);
    this.camera.updateMatrixWorld();

    // Snap target in camera screen plane to exact integer low-res pixel increments
    const unitsPerPixel = (this.camState.viewSize * 2) / this.pipeline.renderHeight;
    if (this.shaderEnabled && unitsPerPixel > 0) {
      this._camRight.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
      this._camUp.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();

      const rx = this._snappedTarget.dot(this._camRight);
      const ry = this._snappedTarget.dot(this._camUp);
      const snappedRx = Math.round(rx / unitsPerPixel) * unitsPerPixel;
      const snappedRy = Math.round(ry / unitsPerPixel) * unitsPerPixel;

      const dRx = snappedRx - rx;
      const dRy = snappedRy - ry;
      this._snappedTarget.addScaledVector(this._camRight, dRx);
      this._snappedTarget.addScaledVector(this._camUp, dRy);

      this.camera.position.copy(this._snappedTarget).add(this._camOffset);
      this.camera.lookAt(this._snappedTarget);
      this.camera.updateMatrixWorld();
    }
    this.camera.updateMatrixWorld();
    this._updateWallCutaways();
  }

  _updateWallCutaways() {
    if (!this.dynamicHandles?.walls) return;
    const yaw = normalizeYaw(this.camState.yaw || 0);
    const walls = this.dynamicHandles.walls;
    const dx = this._camOffset.x;
    const dz = this._camOffset.z;
    const defaultView = Math.abs(yaw) < 0.0005;

    for (const w of walls) {
      // Positive component: camera is on the +X/+Z side of this wall.
      const component = w.axis === 'x' ? dz : dx;
      let h = w.baseHeight;
      if (w.cutaway) {
        const northOrWestBehind = w.axis === 'x' ? dz >= -0.001 : dx >= -0.001;
        if (w.cutaway === 'north') h = northOrWestBehind ? WALL_HEIGHT : LOW_WALL_HEIGHT;
        else if (w.cutaway === 'south' || w.cutaway === 'east') h = northOrWestBehind ? LOW_WALL_HEIGHT : WALL_HEIGHT;
        else if (w.cutaway === 'gamesShared') {
          if (this.cameraMode === 'games_room') h = dx >= -0.001 ? WALL_HEIGHT : LOW_WALL_HEIGHT;
          else h = dx >= -0.001 ? LOW_WALL_HEIGHT : WALL_HEIGHT;
        }
      } else if (!defaultView) {
        const positiveSide = component >= -0.001;
        if (w.axis === 'x' && w.coord === 1) h = positiveSide ? WALL_HEIGHT : LOW_WALL_HEIGHT;
        else if (w.axis === 'z' && w.coord === 1) h = positiveSide ? WALL_HEIGHT : LOW_WALL_HEIGHT;
        else if (w.axis === 'x' && w.coord === 27) h = positiveSide ? w.baseHeight : WALL_HEIGHT;
        else if (w.axis === 'z' && w.coord === 43) h = positiveSide ? w.baseHeight : WALL_HEIGHT;
        else if (w.axis === 'x' && w.coord === 12) h = w.baseHeight;
        else if (w.axis === 'x' && w.coord === 16) h = positiveSide ? w.baseHeight : 1.35;
        else if (w.axis === 'z') h = positiveSide ? w.baseHeight : LOW_WALL_HEIGHT;
      }
      w.height = h;
      w.mesh.scale.y = h / w.baseHeight;
      w.mesh.position.y = h / 2 + 0.08;
      w.mesh.updateMatrixWorld();
    }

    for (const a of this.dynamicHandles.wallAttachments || []) {
      const wall = walls.find((w) => w.axis === a.axis && w.coord === a.coord && a.along >= w.start && a.along <= w.end);
      const visible = !wall || wall.height + 0.08 >= a.top;
      for (const obj of a.objects) obj.visible = visible;
    }
  }

  _pickHousemate(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this._pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointer, this.camera);
    const roots = this.charManager.getPickableRoots();
    const hits = this._raycaster.intersectObjects(roots, true);
    if (hits.length > 0) {
      let obj = hits[0].object;
      while (obj && !obj.userData?.housemateId) {
        obj = obj.parent;
      }
      return obj?.userData?.housemateId || null;
    }
    return null;
  }

  async setupHousemates(housemates) {
    await this.charManager.loadAll(housemates);

    // Clear old captions & emotes
    for (const entry of this.captionMap.values()) {
      clearTimeout(entry.timeout);
      entry.el.remove();
    }
    this.captionMap.clear();
    for (const entry of this.emoteMap.values()) {
      clearTimeout(entry.timeout);
      entry.el.remove();
    }
    this.emoteMap.clear();

    // Place each housemate at an unoccupied spot in their starting room
    for (const hm of housemates) {
      const actor = this.charManager.actors.get(hm.id);
      if (!actor) continue;
      actor.roomId = hm.roomId;
      actor.evicted = Boolean(hm.evicted);
      actor.root.visible = !actor.evicted;

      const spot = this.pickSpot(hm.roomId, hm.id);
      if (spot) {
        actor.spotId = spot.id;
        const p = tileTo3D(spot.col, spot.row);
        const yOff = this._poseYOffset(spot.pose, spot.id);
        actor.root.position.set(p.x, yOff, p.z);
        actor.facingAngle = this._spotFacingAngle(spot);
        actor.model.rotation.y = actor.facingAngle;
        actor.pose = spot.pose || 'idle';
        this.charManager.playAnimation(hm.id, actor.pose, true);
      }

      // Reset portrait frame eviction state
      const pf = this.dynamicHandles.portraitFrames.get(hm.id);
      if (pf) {
        pf.xBar1.visible = actor.evicted;
        pf.xBar2.visible = actor.evicted;
      }
    }

    if (this.selectedId) {
      this.charManager.setSelected(this.selectedId);
    }
    // Resetting the season loads new housemates; keep the current shading mode.
    if (!this.shaderEnabled) this.materialSwitcher.apply(this.scene, false);
  }

  _poseYOffset(pose, spotId) {
    if (pose === 'sleep' || (spotId && spotId.startsWith('bed_'))) return 0.56;
    if (spotId === 'diary_chair') return 0.24;
    if (pose === 'sit') return 0.14;
    return 0.08;
  }

  _spotFacingAngle(spot) {
    if (!spot) return 0;
    if (typeof spot.facingAngle === 'number') return spot.facingAngle;
    if (spot.id === 'diary_chair') return 0; // Face studio camera (+Z)
    if (spot.id === 'stove' || spot.id === 'counter') return Math.PI; // Face North counter (-Z)
    if (spot.id === 'sofa_left' || spot.id === 'sofa_right') return 0; // Face coffee table (+Z)
    if (spot.id === 'sofa_side') return -Math.PI / 2; // Face West toward sofa
    if (spot.id === 'table_left') return Math.PI / 2;
    if (spot.id === 'table_right') return -Math.PI / 2;
    return spot.facing < 0 ? -Math.PI / 4 : Math.PI / 4;
  }

  setCameraMode(mode) {
    this.cameraMode = mode === 'all' || ROOMS[mode] ? mode : 'all';
    const preset = this.cameraPresets[this.cameraMode] || this.cameraPresets.all;

    if (this.camTween) this.camTween.kill();
    this.cameraControls?.reset();
    this.camState.yaw = normalizeYaw(this.camState.yaw || 0);
    this.camTween = gsap.to(this.camState, {
      tx: preset.target.x,
      ty: preset.target.y,
      tz: preset.target.z,
      viewSize: preset.viewSize,
      yaw: 0,
      duration: 0.65,
      ease: 'power2.out'
    });

    // Show clickable room labels only in Overview mode
    const showLabels = this.cameraMode === 'all';
    for (const { el } of this.roomLabelEls.values()) {
      el.style.display = showLabels ? 'block' : 'none';
    }
  }

  cyclePixelPreset() {
    if (!this.shaderEnabled) return this.getPixelPreset();
    this.pixelPresetIndex = (this.pixelPresetIndex + 1) % PIXEL_PRESETS.length;
    this._handleResize();
    return PIXEL_PRESETS[this.pixelPresetIndex];
  }

  getPixelPreset() {
    return PIXEL_PRESETS[this.pixelPresetIndex];
  }

  getFps() {
    return this.fps;
  }

  getPortraitUrl(housemateId) {
    return this.charManager ? this.charManager.getPortraitUrl(housemateId) : '';
  }

  setSelected(housemateId) {
    this.selectedId = housemateId;
    if (this.charManager) this.charManager.setSelected(housemateId);
  }

  setSpeed(mult) {
    this.speedMult = mult || 1;
  }

  setPhase(phase) {
    this.phase = phase;
    this.updateLighting();
  }

  setNightVision(enabled) {
    this.nightVision = Boolean(enabled);
    if (this.pipeline) this.pipeline.setNightVision(this.nightVision);
    this._updateDirectCanvasFilter();
    this.updateLighting();
  }

  updateLighting() {
    if (!this.keyLight) return;

    if (this.nightVision) {
      this.scene.background.set('#081a0e');
      this.hemiLight.color.set('#b8ffc9');
      this.hemiLight.groundColor.set('#1a3d24');
      this.hemiLight.intensity = 1.05;
      this.keyLight.color.set('#d2ffde');
      this.keyLight.intensity = 1.15;
      this.fillLight.intensity = 0.45;
      for (const l of this.dynamicHandles.lampLights) l.intensity = 0.9;
      if (this.dynamicHandles.diarySpot) this.dynamicHandles.diarySpot.intensity = 2.0;
      return;
    }

    if (this.phase === 'Evening') {
      this.scene.background.set('#151326');
      this.hemiLight.color.set('#ffc58a');
      this.hemiLight.groundColor.set('#2b2547');
      this.hemiLight.intensity = 0.72;
      this.keyLight.color.set('#ff9e5e');
      this.keyLight.intensity = 1.12;
      this.fillLight.color.set('#6366f1');
      this.fillLight.intensity = 0.42;
      for (const l of this.dynamicHandles.lampLights) l.intensity = 1.65;
      if (this.dynamicHandles.diarySpot) this.dynamicHandles.diarySpot.intensity = 3.0;
    } else if (this.phase === 'Night') {
      this.scene.background.set('#0b0e1a');
      this.hemiLight.color.set('#7fa2e8');
      this.hemiLight.groundColor.set('#171c30');
      this.hemiLight.intensity = 0.55;
      this.keyLight.color.set('#8ab4f8');
      this.keyLight.intensity = 0.65;
      this.fillLight.color.set('#3b82f6');
      this.fillLight.intensity = 0.35;
      for (const l of this.dynamicHandles.lampLights) l.intensity = 1.9;
      if (this.dynamicHandles.diarySpot) this.dynamicHandles.diarySpot.intensity = 3.4;
    } else if (this.phase === 'Afternoon') {
      this.scene.background.set('#161b2e');
      this.hemiLight.color.set('#fff8e7');
      this.hemiLight.groundColor.set('#3f4868');
      this.hemiLight.intensity = 0.98;
      this.keyLight.color.set('#fff4d2');
      this.keyLight.intensity = 1.65;
      this.fillLight.color.set('#93c5fd');
      this.fillLight.intensity = 0.45;
      for (const l of this.dynamicHandles.lampLights) l.intensity = 0.5;
      if (this.dynamicHandles.diarySpot) this.dynamicHandles.diarySpot.intensity = 2.4;
    } else {
      // Morning (warm crisp daytime)
      this.scene.background.set('#14192b');
      this.hemiLight.color.set('#fff5e4');
      this.hemiLight.groundColor.set('#3a4361');
      this.hemiLight.intensity = 0.95;
      this.keyLight.color.set('#fff0cf');
      this.keyLight.intensity = 1.55;
      this.fillLight.color.set('#93c5fd');
      this.fillLight.intensity = 0.42;
      for (const l of this.dynamicHandles.lampLights) l.intensity = 0.65;
      if (this.dynamicHandles.diarySpot) this.dynamicHandles.diarySpot.intensity = 2.4;
    }
  }

  pickSpot(roomId, actorId, preferredPose = null, forcedSpotId = null, preferredSpotIds = null) {
    const room = ROOMS[roomId];
    if (!room || !room.spots?.length) return null;
    if (forcedSpotId) {
      const exact = room.spots.find((s) => s.id === forcedSpotId);
      if (exact) return exact;
    }

    const occupied = new Set();
    for (const a of this.charManager.actors.values()) {
      if (a.id !== actorId && a.roomId === roomId && !a.evicted && a.spotId) {
        occupied.add(a.spotId);
      }
    }

    const free = room.spots.filter((s) => !occupied.has(s.id));
    const pool = free.length > 0 ? free : room.spots;
    if (preferredSpotIds?.length) {
      const preferred = pool.filter((s) => preferredSpotIds.includes(s.id));
      if (preferred.length) return preferred[Math.floor(Math.random() * preferred.length)];
      // When the station is occupied, choose another free spot rather than overlapping.
      if (free.length) return free[Math.floor(Math.random() * free.length)];
    }
    if (roomId === 'games_room' && !preferredPose) {
      const standing = pool.filter((s) => s.pose === 'idle');
      if (standing.length) return standing[Math.floor(Math.random() * standing.length)];
    }
    if (preferredPose) {
      const matched = pool.filter((s) => s.pose === preferredPose);
      if (matched.length > 0) return matched[Math.floor(Math.random() * matched.length)];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  moveAndAct({ agent, target, fromRoomId, toRoomId, actionDef, speech, spotId }) {
    const actor = this.charManager.actors.get(agent.id);
    if (!actor || actor.evicted) return;

    const animKey = actionDef?.animation || 'idle';
    const preferredPose = (animKey === 'sit' || animKey === 'sleep' || animKey === 'cook') ? animKey : null;
    const spot = this.pickSpot(toRoomId, agent.id, preferredPose, spotId, actionDef?.preferredSpots);
    if (!spot) return;

    actor.roomId = toRoomId;
    actor.spotId = spot.id;

    if (actor.tween) {
      actor.tween.kill();
      actor.tween = null;
    }

    const dest2D = tileToWorld(spot.col, spot.row);
    const from2D = {
      x: (actor.root.position.x / 0.78 + 22) * 16,
      y: (actor.root.position.z / 0.78 + 14) * 16
    };
    const waypoints2D = buildWaypoints(fromRoomId, from2D, toRoomId, dest2D);
    const waypoints3D = waypoints2D.map((pt) => world2DTo3D(pt.x, pt.y));

    const finishAction = () => {
      actor.root.position.y = this._poseYOffset(animKey, spot.id);
      actor.pose = animKey;
      this.charManager.playAnimation(agent.id, animKey);

      // Face target housemate if interacting in same room, otherwise use furniture spot facing
      const facesFurniture = actionDef?.id?.startsWith('play_');
      const targetActor = target && !facesFurniture ? this.charManager.actors.get(target.id) : null;
      if (targetActor && !targetActor.evicted && targetActor.roomId === toRoomId) {
        const dx = targetActor.root.position.x - actor.root.position.x;
        const dz = targetActor.root.position.z - actor.root.position.z;
        if (Math.hypot(dx, dz) > 0.1) {
          actor.facingAngle = Math.atan2(dx, dz);
          if (targetActor.pose !== 'sleep') {
            targetActor.facingAngle = Math.atan2(-dx, -dz);
          }
        }
      } else {
        actor.facingAngle = this._spotFacingAngle(spot);
      }

      this.showEmote(actor, actionDef?.emote || animKey);
      this.showCaption(actor, agent, actionDef, speech);
    };

    // Walk along waypoints if meaningful distance
    const totalDist = waypoints3D.reduce((acc, pt, i) => {
      const prev = i === 0 ? { x: actor.root.position.x, z: actor.root.position.z } : waypoints3D[i - 1];
      return acc + Math.hypot(pt.x - prev.x, pt.z - prev.z);
    }, 0);

    if (totalDist < 0.35) {
      const last = waypoints3D[waypoints3D.length - 1];
      actor.root.position.x = last.x;
      actor.root.position.z = last.z;
      finishAction();
      return;
    }

    actor.root.position.y = 0.08;
    this.charManager.playAnimation(agent.id, 'walk');

    const tl = gsap.timeline({ onComplete: finishAction });
    let curX = actor.root.position.x;
    let curZ = actor.root.position.z;
    const walkSpeed = 4.8 * this.speedMult; // world units / sec

    for (const pt of waypoints3D) {
      const segDist = Math.hypot(pt.x - curX, pt.z - curZ);
      if (segDist < 0.05) continue;
      const segDur = Math.max(0.18, segDist / walkSpeed);
      const angle = Math.atan2(pt.x - curX, pt.z - curZ);

      tl.call(() => {
        actor.facingAngle = angle;
      });
      tl.to(actor.root.position, {
        x: pt.x,
        z: pt.z,
        duration: segDur,
        ease: 'none'
      });
      curX = pt.x;
      curZ = pt.z;
    }
    actor.tween = tl;
  }

  showEmote(actor, emoteKey) {
    const existing = this.emoteMap.get(actor.id);
    if (existing) {
      clearTimeout(existing.timeout);
      existing.el.remove();
    }

    const el = document.createElement('div');
    el.className = 'emote-bubble-3d';
    el.textContent = EMOTE_EMOJI[emoteKey] || '✨';
    this.overlayLayer.appendChild(el);

    const timeout = setTimeout(() => {
      el.remove();
      if (this.emoteMap.get(actor.id)?.el === el) this.emoteMap.delete(actor.id);
    }, Math.max(1800, 3200 / this.speedMult));

    this.emoteMap.set(actor.id, { el, timeout });
  }

  showCaption(actor, agent, actionDef, speech) {
    // Keep at most 2 captions visible so stage stays uncluttered
    if (this.captionMap.size >= 2) {
      const oldestKey = this.captionMap.keys().next().value;
      const oldest = this.captionMap.get(oldestKey);
      if (oldest) {
        clearTimeout(oldest.timeout);
        oldest.el.remove();
        this.captionMap.delete(oldestKey);
      }
    }

    const existing = this.captionMap.get(actor.id);
    if (existing) {
      clearTimeout(existing.timeout);
      existing.el.remove();
    }

    const el = document.createElement('div');
    el.className = 'caption-bubble-3d';
    el.style.borderColor = agent.accentColor || '#7aa2f7';

    const tag = actionDef?.label ? `[${actionDef.label}] ` : '';
    const text = (speech || '').trim();
    const shortText = text.length > 82 ? text.slice(0, 79) + '…' : text;
    el.innerHTML = `<span class="cap-name" style="color:${agent.accentColor || '#fff'}">${agent.name}</span> <span class="cap-tag">${tag}</span>${shortText}`;
    this.overlayLayer.appendChild(el);

    const timeout = setTimeout(() => {
      el.remove();
      if (this.captionMap.get(actor.id)?.el === el) this.captionMap.delete(actor.id);
    }, Math.max(2400, 4800 / this.speedMult));

    this.captionMap.set(actor.id, { el, timeout });
  }

  markEvicted(housemateId) {
    if (this.charManager) this.charManager.markEvicted(housemateId);
    const pf = this.dynamicHandles.portraitFrames.get(housemateId);
    if (pf) {
      pf.xBar1.visible = true;
      pf.xBar2.visible = true;
      pf.bg.material.color.set('#3f3f46');
    }
  }

  _projectToScreen(worldPos) {
    const w = this.mountEl.clientWidth || 960;
    const h = this.mountEl.clientHeight || 540;
    this._tmpVec.copy(worldPos).project(this.camera);
    return {
      x: (this._tmpVec.x * 0.5 + 0.5) * w,
      y: (-this._tmpVec.y * 0.5 + 0.5) * h,
      inView: this._tmpVec.x >= -1.15 && this._tmpVec.x <= 1.15 && this._tmpVec.y >= -1.15 && this._tmpVec.y <= 1.15
    };
  }

  _updateOverlays() {
    // Room labels (overview mode)
    if (this.cameraMode === 'all') {
      for (const { el, worldPos } of this.roomLabelEls.values()) {
        const pt = this._projectToScreen(worldPos);
        el.style.visibility = pt.inView ? 'visible' : 'hidden';
        el.style.transform = `translate(${Math.round(pt.x)}px, ${Math.round(pt.y)}px) translate(-50%, -50%)`;
      }
    }

    // Emote bubbles
    for (const [id, entry] of this.emoteMap.entries()) {
      const actor = this.charManager.actors.get(id);
      if (!actor || actor.evicted) {
        entry.el.style.display = 'none';
        continue;
      }
      const headPos = new THREE.Vector3(
        actor.root.position.x,
        actor.root.position.y + 2.45,
        actor.root.position.z
      );
      const pt = this._projectToScreen(headPos);
      entry.el.style.display = pt.inView ? 'block' : 'none';
      entry.el.style.transform = `translate(${Math.round(pt.x)}px, ${Math.round(pt.y)}px) translate(-50%, -100%)`;
    }

    // Speech captions
    const w = this.mountEl.clientWidth || 960;
    for (const [id, entry] of this.captionMap.entries()) {
      const actor = this.charManager.actors.get(id);
      if (!actor || actor.evicted) {
        entry.el.style.display = 'none';
        continue;
      }
      const headPos = new THREE.Vector3(
        actor.root.position.x,
        actor.root.position.y + 2.85,
        actor.root.position.z
      );
      const pt = this._projectToScreen(headPos);
      const clampedX = Math.max(120, Math.min(w - 120, pt.x));
      const clampedY = Math.max(52, pt.y);
      entry.el.style.display = pt.inView ? 'block' : 'none';
      entry.el.style.transform = `translate(${Math.round(clampedX)}px, ${Math.round(clampedY)}px) translate(-50%, -100%)`;
    }
  }

  _frame() {
    const dt = this._clock.getDelta();
    const elapsed = this._clock.elapsedTime;

    // Animate pool water & blinking Diary Room REC LED
    if (this.dynamicHandles.poolWater) {
      this.dynamicHandles.poolWater.uniforms.uTime.value = elapsed;
    }
    if (this.dynamicHandles.diaryLed) {
      const blinkOn = Math.sin(elapsed * 5.0) > 0;
      this.dynamicHandles.diaryLed.material.emissiveIntensity = blinkOn ? 1.8 : 0.1;
    }

    // Update character animations & smooth turning
    if (this.charManager) {
      this.charManager.update(dt, this.speedMult);
    }

    // Apply free-camera movement first, then snap to the current pixel grid.
    this.cameraControls?.update(dt);
    this._updateCameraImmediate();

    if (this.shaderEnabled) {
      // Render low-res pixel-art pipeline
      this.pipeline.render(this.scene, this.camera, elapsed);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }

    // Project HTML captions/emotes/labels
    this._updateOverlays();

    // FPS counter
    this._fpsFrames++;
    const now = performance.now();
    if (now - this._fpsLast >= 500) {
      this.fps = Math.round((this._fpsFrames * 1000) / (now - this._fpsLast));
      this._fpsFrames = 0;
      this._fpsLast = now;
    }
  }

  dispose() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this._resizeObserver?.disconnect();
    this.cameraControls?.dispose();
    this.camTween?.kill();
    for (const r of [this.pixelRenderer, this.smoothRenderer]) {
      if (!r) continue;
      r.dispose();
    }
    this.pipeline?.dispose();
    this.materialSwitcher.dispose();
  }
}
