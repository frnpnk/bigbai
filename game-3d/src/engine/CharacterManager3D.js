import * as THREE from 'three';
import { BODY_SHAPE_LIMITS } from '../data/bodyShapeConfig.js';
import { prepareOutfitCoverage, updateOutfitCoverage } from './OutfitCoverage.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getToonGradientMap, makeToonMaterial } from './PixelShaderPipeline.js';

const CHAR_SCALE = 1.18;

export const CHARACTER_STYLES = ['blocky', 'ps1', 'realistic'];
export const CHARACTER_STYLE_LABELS = {
  blocky: 'Blocky',
  ps1: 'PS1',
  realistic: 'Realistic'
};
export const DEFAULT_CHARACTER_STYLE = 'blocky';

export const BODY_SHAPE_STORAGE_KEY = 'ai_bb_3d_body_shapes_v1';
export const DEFAULT_BODY_SHAPE = Object.freeze({
  chest_size: 0.0,
  hips_size: 0.0,
  waist: 0.0,
  build: 0.0,
  height: 1.0
});
// All slider ranges are defined in src/data/bodyShapeConfig.js.
export { BODY_SHAPE_LIMITS };
export const BODY_SHAPE_DEFS = [
  { key: 'chest_size', label: 'Chest',  step: 0.05, defaultValue: 0.0 },
  { key: 'hips_size',  label: 'Hips',   step: 0.05, defaultValue: 0.0 },
  { key: 'waist',      label: 'Waist',  step: 0.05, defaultValue: 0.0 },
  { key: 'build',      label: 'Build',  step: 0.05, defaultValue: 0.0 },
  { key: 'height',     label: 'Height', step: 0.01, defaultValue: 1.0 }
];
export function getBodyShapeDefs(style = DEFAULT_CHARACTER_STYLE) {
  const limits = BODY_SHAPE_LIMITS[style] || BODY_SHAPE_LIMITS[DEFAULT_CHARACTER_STYLE];
  return BODY_SHAPE_DEFS.map((d) => ({ ...d, min: limits[d.key].min, max: limits[d.key].max }));
}

function clampBodyShape(raw, fallback = DEFAULT_BODY_SHAPE, style = DEFAULT_CHARACTER_STYLE) {
  const out = {};
  for (const def of getBodyShapeDefs(style)) {
    const val = raw && typeof raw[def.key] === 'number' && Number.isFinite(raw[def.key])
      ? raw[def.key]
      : (typeof fallback?.[def.key] === 'number' ? fallback[def.key] : def.defaultValue);
    out[def.key] = Math.max(def.min, Math.min(def.max, val));
  }
  return out;
}

function loadSavedBodyShapes() {
  try {
    const raw = localStorage.getItem(BODY_SHAPE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    // Clamp loaded values to the union of the configured style limits so that
    // values allowed by another style survive a style switch.
    const out = {};
    for (const [id, saved] of Object.entries(parsed)) {
      if (!saved || typeof saved !== 'object') continue;
      const shape = { ...saved };
      for (const { key } of BODY_SHAPE_DEFS) {
        if (!(key in shape)) continue;
        const val = shape[key];
        if (typeof val !== 'number' || !Number.isFinite(val)) {
          delete shape[key];
          continue;
        }
        const ranges = Object.values(BODY_SHAPE_LIMITS).map((limits) => limits[key]);
        const min = Math.min(...ranges.map((r) => r.min));
        const max = Math.max(...ranges.map((r) => r.max));
        shape[key] = Math.max(min, Math.min(max, val));
      }
      out[id] = shape;
    }
    return out;
  } catch {
    return {};
  }
}

function saveBodyShapes(mapObj) {
  try {
    localStorage.setItem(BODY_SHAPE_STORAGE_KEY, JSON.stringify(mapObj));
  } catch {}
}


export const OUTFIT_STORAGE_KEY = 'ai_bb_3d_outfits_v1';
export const OUTFITS = ['everyday', 'underwear', 'swimwear', 'gym', 'pyjamas'];
export const OUTFIT_LABELS = {
  everyday: 'Everyday',
  underwear: 'Underwear',
  swimwear: 'Swimwear',
  gym: 'Gym',
  pyjamas: 'Pyjamas'
};
const OUTFIT_PIECES = {
  everyday: ['outfit_top', 'outfit_bottom'],
  underwear: ['body_fill', 'outfit_underwear_top', 'outfit_underwear_bottom'],
  swimwear: ['body_fill', 'outfit_swimwear'],
  gym: ['body_fill', 'outfit_gym_top', 'outfit_gym_bottom'],
  pyjamas: ['body_fill', 'outfit_pyjamas_top', 'outfit_pyjamas_bottom']
};
const OUTFIT_MESH_NAMES = new Set(Object.values(OUTFIT_PIECES).flat());

function loadSavedOutfits() {
  try {
    const raw = localStorage.getItem(OUTFIT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (OUTFITS.includes(val)) out[id] = val;
    }
    return out;
  } catch {
    return {};
  }
}

function saveOutfits(mapObj) {
  try {
    localStorage.setItem(OUTFIT_STORAGE_KEY, JSON.stringify(mapObj));
  } catch {}
}



// Shared uniform so subtle PS1 vertex snapping can be toggled cleanly at runtime
export const PS1_SNAP_UNIFORM = { value: 1.0 };
const PS1_SNAP_GRID = 'vec2(220.0, 124.0)';

/**
 * Attach subtle PlayStation-1-style clip-space vertex snapping to a material.
 */
export function attachPs1VertexSnap(material) {
  material.customProgramCacheKey = () => 'ps1_vertex_snap_v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPs1SnapEnabled = PS1_SNAP_UNIFORM;
    shader.vertexShader = 'uniform float uPs1SnapEnabled;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      if (uPs1SnapEnabled > 0.5 && gl_Position.w > 0.0001) {
        vec2 ps1Grid = ${PS1_SNAP_GRID};
        vec2 snapped = floor((gl_Position.xy / gl_Position.w) * ps1Grid + 0.5) / ps1Grid;
        gl_Position.xy = snapped * gl_Position.w;
      }`
    );
  };
  return material;
}

const SKIN_HEX = {
  warm: '#e2a57a',
  light: '#f3cfb8',
  deep: '#7c4d32',
  tan: '#c88c64',
  warm_fair: '#eabca0'
};

/**
 * Build a crisp 32x32 pixel-art portrait data URL for the roster/inspector UI.
 */
export function buildPortraitDataUrl(hm) {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#181c2b';
  ctx.fillRect(0, 0, 48, 48);
  ctx.fillStyle = hm.accentColor || '#7aa2f7';
  ctx.globalAlpha = 0.25;
  ctx.fillRect(2, 2, 44, 44);
  ctx.globalAlpha = 1;

  const skin = SKIN_HEX[hm.appearance?.skin] || '#e2a57a';
  const hair = hm.appearance?.hairColor || '#2a1d17';
  const outfit = hm.appearance?.outfitColor || hm.accentColor || '#e06c75';

  ctx.fillStyle = outfit;
  ctx.fillRect(10, 34, 28, 14);
  ctx.fillStyle = skin;
  ctx.fillRect(20, 29, 8, 7);
  ctx.fillStyle = skin;
  ctx.fillRect(14, 12, 20, 19);
  ctx.fillStyle = hair;
  ctx.fillRect(12, 8, 24, 9);
  ctx.fillRect(12, 12, 4, 10);
  ctx.fillRect(32, 12, 4, 10);
  ctx.fillStyle = '#111827';
  ctx.fillRect(18, 20, 3, 4);
  ctx.fillRect(27, 20, 3, 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(18, 20, 1, 1);
  ctx.fillRect(27, 20, 1, 1);
  ctx.fillStyle = '#7f3b3b';
  ctx.fillRect(21, 26, 6, 2);

  ctx.strokeStyle = hm.accentColor || '#7aa2f7';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 46, 46);

  return c.toDataURL('image/png');
}

/**
 * Procedural low-poly fallback character in case a GLB ever fails to load.
 */
function buildProceduralCharacter(hm) {
  const group = new THREE.Group();
  const skin = SKIN_HEX[hm.appearance?.skin] || '#e2a57a';
  const hair = hm.appearance?.hairColor || '#2a1d17';
  const outfit = hm.appearance?.outfitColor || hm.accentColor || '#e06c75';

  const mk = (w, h, d, col, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), makeToonMaterial(col));
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  mk(0.16, 0.72, 0.16, '#1e293b', -0.11, 0.36, 0);
  mk(0.16, 0.72, 0.16, '#1e293b', 0.11, 0.36, 0);
  mk(0.46, 0.56, 0.26, outfit, 0, 0.98, 0);
  mk(0.14, 0.52, 0.14, outfit, -0.32, 0.96, 0);
  mk(0.14, 0.52, 0.14, outfit, 0.32, 0.96, 0);
  mk(0.38, 0.38, 0.36, skin, 0, 1.48, 0);
  mk(0.42, 0.16, 0.40, hair, 0, 1.66, -0.02);

  return { scene: group, animations: [] };
}

function configurePs1Texture(tex) {
  if (!tex) return tex;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Convert loaded GLB materials to 3-band MeshToonMaterial while preserving
 * textures, alpha clipping, exact colors, and PS1 nearest-neighbor filtering.
 */
function convertSingleMaterial(srcMat, gradientMap, style) {
  if (!srcMat) return srcMat;
  const name = (srcMat.name || '').toLowerCase();
  const hasMap = Boolean(srcMat.map);
  const baseColor = srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff);
  const isPs1 = style === 'ps1';

  if (isPs1 && srcMat.map) {
    configurePs1Texture(srcMat.map);
  }

  const isAlphaClip = !isPs1 && Boolean(
    srcMat.alphaTest > 0 ||
    srcMat.transparent ||
    name.includes('hair') ||
    name.includes('eyebrow')
  );

  // Legacy blocky unlit detail (only when there is no texture map)
  const isLegacyUnlit = !hasMap && (name.includes('eye') || name.includes('mouth') || name.includes('white'));
  if (isLegacyUnlit) {
    return new THREE.MeshBasicMaterial({
      name: srcMat.name,
      color: baseColor
    });
  }

  const mat = new THREE.MeshToonMaterial({
    name: srcMat.name,
    color: baseColor,
    map: srcMat.map || null,
    gradientMap,
    alphaTest: isAlphaClip ? Math.max(srcMat.alphaTest || 0, 0.42) : 0,
    transparent: false,
    side: isAlphaClip ? THREE.DoubleSide : (srcMat.side ?? THREE.FrontSide)
  });

  if (isPs1) {
    mat.userData.isPs1Material = true;
    attachPs1VertexSnap(mat);
  }
  return mat;
}

function applyToonMaterials(root, housemateId, style) {
  const gradientMap = getToonGradientMap();
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.userData.housemateId = housemateId;
    obj.castShadow = true;
    obj.receiveShadow = true;
    if (obj.isSkinnedMesh) {
      obj.frustumCulled = false;
    }

    if (!obj.material) return;
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => convertSingleMaterial(m, gradientMap, style));
    } else {
      obj.material = convertSingleMaterial(obj.material, gradientMap, style);
    }
  });
}

function disposeModelSubtree(root) {
  if (!root) return;
  const disposedMats = new Set();
  const disposedTex = new Set();
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
    for (const m of mats) {
      if (!m || disposedMats.has(m)) continue;
      disposedMats.add(m);
      if (m.map && !disposedTex.has(m.map)) {
        disposedTex.add(m.map);
        m.map.dispose();
      }
      m.dispose();
    }
  });
}

export class CharacterManager3D {
  constructor(scene, initialStyle = DEFAULT_CHARACTER_STYLE) {
    this.scene = scene;
    this.loader = new GLTFLoader();
    this.actors = new Map();
    this.portraits = new Map();
    this.housematesData = new Map();
    this.style = CHARACTER_STYLES.includes(initialStyle) ? initialStyle : DEFAULT_CHARACTER_STYLE;
    this.usedRealModels = 0;
    this.usedFallbacks = 0;
    this._styleSeq = 0;
    this.bodyShapeOverrides = loadSavedBodyShapes();
    this.outfitChoices = loadSavedOutfits();
  }

  _modelUrl(hmId, style = this.style) {
    return `./models/${style}/${hmId}.glb`;
  }

  async _fetchGltf(hm, style) {
    try {
      const gltf = await this.loader.loadAsync(this._modelUrl(hm.id, style));
      return { gltf, isReal: true };
    } catch (err) {
      console.warn(`[CharacterManager3D] Failed to load ${this._modelUrl(hm.id, style)}, using procedural fallback:`, err);
      return { gltf: buildProceduralCharacter(hm), isReal: false };
    }
  }

  _buildMixerAndClips(model, animations) {
    const mixer = new THREE.AnimationMixer(model);
    const clips = new Map();
    for (const clip of animations || []) {
      const key = clip.name.toLowerCase().trim();
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      clips.set(key, action);
    }
    return { mixer, clips };
  }

  async loadAll(housemates) {
    for (const actor of this.actors.values()) {
      actor.mixer.stopAllAction();
      disposeModelSubtree(actor.model);
      this.scene.remove(actor.root);
    }
    this.actors.clear();
    this.housematesData.clear();
    this.usedRealModels = 0;
    this.usedFallbacks = 0;

    for (const hm of housemates) {
      this.housematesData.set(hm.id, hm);
    }
    await Promise.all(housemates.map((hm) => this._loadOne(hm)));
  }

  async _loadOne(hm) {
    this.portraits.set(hm.id, buildPortraitDataUrl(hm));

    const root = new THREE.Group();
    root.name = `Housemate_${hm.id}`;
    root.userData.housemateId = hm.id;

    const { gltf, isReal } = await this._fetchGltf(hm, this.style);
    if (isReal) this.usedRealModels++;
    else this.usedFallbacks++;

    const model = gltf.scene;
    model.scale.setScalar(CHAR_SCALE);
    applyToonMaterials(model, hm.id, this.style);
    if (isReal) prepareOutfitCoverage(model);
    root.add(model);

    // Subtle ground contact shadow disc
    const shadowGeo = new THREE.CircleGeometry(0.46, 12);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x090b12,
      transparent: true,
      opacity: 0.36,
      depthWrite: false
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.position.y = 0.095;
    root.add(shadowDisc);

    // Selection ring around feet
    const ringGeo = new THREE.RingGeometry(0.48, 0.62, 16);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hm.accentColor || '#7aa2f7'),
      side: THREE.DoubleSide
    });
    const selectRing = new THREE.Mesh(ringGeo, ringMat);
    selectRing.position.y = 0.11;
    selectRing.visible = false;
    root.add(selectRing);

    const { mixer, clips } = this._buildMixerAndClips(model, gltf.animations);

    const actor = {
      id: hm.id,
      name: hm.name,
      accentColor: hm.accentColor || '#7aa2f7',
      root,
      model,
      selectRing,
      mixer,
      clips,
      isRealModel: isReal,
      currentClipKey: null,
      currentAction: null,
      roomId: hm.roomId,
      spotId: null,
      pose: 'idle',
      facingAngle: 0,
      evicted: Boolean(hm.evicted),
      tween: null
    };

    root.visible = !actor.evicted;
    this.scene.add(root);
    this.actors.set(hm.id, actor);
    this.applyBodyShape(hm.id);
    this.applyOutfit(hm.id);
    this.playAnimation(hm.id, 'idle', true);
  }

  /**
   * Hot-swap all housemate models to another style ('blocky' | 'ps1' | 'realistic')
   * without resetting positions, active animations, selection, or simulation state.
   */
  async setStyle(newStyle, onBeforeDispose = null) {
    if (!CHARACTER_STYLES.includes(newStyle)) return this.style;
    const seq = ++this._styleSeq;
    const entries = Array.from(this.actors.values());

    // Fetch all new GLBs first so the swap happens atomically with no blank frames
    const loaded = await Promise.all(
      entries.map(async (actor) => {
        const hm = this.housematesData.get(actor.id) || { id: actor.id, name: actor.name, accentColor: actor.accentColor };
        const res = await this._fetchGltf(hm, newStyle);
        return { actor, ...res };
      })
    );

    // If another style switch started while we were loading, discard this stale batch
    if (seq !== this._styleSeq) {
      for (const item of loaded) disposeModelSubtree(item.gltf.scene);
      return this.style;
    }

    this.style = newStyle;
    this.usedRealModels = 0;
    this.usedFallbacks = 0;

    for (const { actor, gltf, isReal } of loaded) {
      if (isReal) this.usedRealModels++;
      else this.usedFallbacks++;

      const prevClipKey = actor.currentClipKey || actor.pose || 'idle';
      const prevRotY = actor.model ? actor.model.rotation.y : actor.facingAngle;
      const oldModel = actor.model;

      actor.mixer.stopAllAction();
      if (oldModel) {
        if (onBeforeDispose) onBeforeDispose(oldModel);
        actor.root.remove(oldModel);
        disposeModelSubtree(oldModel);
      }

      const newModel = gltf.scene;
      newModel.scale.setScalar(CHAR_SCALE);
      newModel.rotation.y = prevRotY;
      applyToonMaterials(newModel, actor.id, newStyle);
      if (isReal) prepareOutfitCoverage(newModel);
      actor.root.add(newModel);

      const { mixer, clips } = this._buildMixerAndClips(newModel, gltf.animations);
      actor.model = newModel;
      actor.mixer = mixer;
      actor.clips = clips;
      actor.isRealModel = isReal;
      actor.currentClipKey = null;
      actor.currentAction = null;

      this.applyBodyShape(actor.id);
      this.applyOutfit(actor.id);
      this.playAnimation(actor.id, prevClipKey, true);
    }

    return this.style;
  }

  getDefaultBodyShape(housemateId) {
    const hm = this.housematesData.get(housemateId);
    return clampBodyShape(hm?.bodyShape || null, DEFAULT_BODY_SHAPE, this.style);
  }

  getBodyShape(housemateId) {
    const def = this.getDefaultBodyShape(housemateId);
    const saved = this.bodyShapeOverrides[housemateId];
    return saved ? clampBodyShape({ ...def, ...saved }, def, this.style) : def;
  }

  setBodyShape(housemateId, patch, persist = true) {
    const cur = this.getBodyShape(housemateId);
    const changes = patch || {};
    const next = clampBodyShape({ ...cur, ...changes }, cur, this.style);
    // Keep untouched saved values allowed by another style. Rendering still
    // uses the active style's limits, and editing a slider replaces its value.
    const stored = { ...next };
    const previous = this.bodyShapeOverrides[housemateId];
    if (previous) {
      for (const { key } of BODY_SHAPE_DEFS) {
        const val = previous[key];
        if (Object.prototype.hasOwnProperty.call(changes, key) || typeof val !== 'number' || !Number.isFinite(val)) continue;
        const ranges = Object.values(BODY_SHAPE_LIMITS).map((limits) => limits[key]);
        const retained = Math.max(Math.min(...ranges.map((r) => r.min)), Math.min(Math.max(...ranges.map((r) => r.max)), val));
        if (retained !== next[key]) stored[key] = retained;
      }
    }
    this.bodyShapeOverrides[housemateId] = stored;
    if (persist) saveBodyShapes(this.bodyShapeOverrides);
    this.applyBodyShape(housemateId, next);
    return next;
  }

  resetBodyShape(housemateId, persist = true) {
    delete this.bodyShapeOverrides[housemateId];
    if (persist) saveBodyShapes(this.bodyShapeOverrides);
    const def = this.getDefaultBodyShape(housemateId);
    this.applyBodyShape(housemateId, def);
    return def;
  }

  applyBodyShape(housemateId, shapeOverride = null) {
    const actor = this.actors.get(housemateId);
    if (!actor || !actor.model) return;
    const shape = shapeOverride ? clampBodyShape(shapeOverride, this.getDefaultBodyShape(housemateId), this.style) : this.getBodyShape(housemateId);

    // Apply height via model scale (slight XZ compensation keeps human proportions natural & soles at y=0)
    const h = shape.height ?? 1.0;
    const xz = 1.0 + (h - 1.0) * 0.55;
    actor.model.scale.set(CHAR_SCALE * xz, CHAR_SCALE * h, CHAR_SCALE * xz);

    // Apply morph targets across every mesh in the character (body + all clothing layers)
    actor.model.traverse((obj) => {
      if (!obj.isMesh || !obj.morphTargetDictionary || !obj.morphTargetInfluences) return;
      for (const key of ['chest_size', 'hips_size', 'waist', 'build']) {
        const idx = obj.morphTargetDictionary[key];
        if (idx !== undefined) {
          obj.morphTargetInfluences[idx] = shape[key] ?? 0.0;
        }
        const armIdx = obj.morphTargetDictionary['arm_clear_' + key];
        if (armIdx !== undefined) {
          let clearance = Math.max(0, shape[key] ?? 0.0);
          // Keep Blocky hands close to the body at the largest hip sizes.
          if (this.style === 'blocky' && key === 'hips_size' && clearance > 1.75) {
            clearance = 1.75 + (clearance - 1.75) * 0.15;
          }
          obj.morphTargetInfluences[armIdx] = clearance;
        }
      }
    });
  }

  getOutfit(housemateId) {
    const saved = this.outfitChoices[housemateId];
    return OUTFITS.includes(saved) ? saved : 'everyday';
  }

  setOutfit(housemateId, outfit, persist = true) {
    const next = OUTFITS.includes(outfit) ? outfit : 'everyday';
    if (next === 'everyday') delete this.outfitChoices[housemateId];
    else this.outfitChoices[housemateId] = next;
    if (persist) saveOutfits(this.outfitChoices);
    this.applyOutfit(housemateId);
    return next;
  }

  resetOutfit(housemateId, persist = true) {
    return this.setOutfit(housemateId, 'everyday', persist);
  }

  applyOutfit(housemateId) {
    const actor = this.actors.get(housemateId);
    if (!actor || !actor.model) return;
    const outfit = this.getOutfit(housemateId);
    const supported = this.style === 'ps1' || this.style === 'realistic';
    const visible = new Set(OUTFIT_PIECES[supported ? outfit : 'everyday']);
    updateOutfitCoverage(actor.model, supported ? outfit : "everyday");
    actor.model.traverse((obj) => {
      if (!obj.isMesh) return;
      const baseName = obj.name.replace(/_\d+$/, '');
      if (!OUTFIT_MESH_NAMES.has(obj.name) && !OUTFIT_MESH_NAMES.has(baseName)) return;
      const key = OUTFIT_MESH_NAMES.has(obj.name) ? obj.name : baseName;
      obj.visible = visible.has(key);
      if (obj.name !== 'outfit_top' && obj.name !== 'outfit_bottom' && obj.name !== 'body_fill') {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && m.side !== THREE.DoubleSide) {
            m.side = THREE.DoubleSide;
            m.needsUpdate = true;
          }
        }
      }
    });
  }

  playAnimation(housemateId, animKey, immediate = false) {
    const actor = this.actors.get(housemateId);
    if (!actor || actor.clips.size === 0) return;

    const req = (animKey || 'idle').toLowerCase();
    const resolvedKey = actor.clips.has(req)
      ? req
      : (actor.clips.has('interact') ? 'interact' : (actor.clips.has('idle') ? 'idle' : Array.from(actor.clips.keys())[0]));

    if (actor.currentClipKey === resolvedKey && actor.currentAction?.isRunning()) {
      return;
    }

    const nextAction = actor.clips.get(resolvedKey);
    if (!nextAction) return;

    nextAction.reset();
    nextAction.enabled = true;
    nextAction.setEffectiveTimeScale(1.0);
    nextAction.setEffectiveWeight(1.0);
    nextAction.play();

    if (!immediate && actor.currentAction && actor.currentAction !== nextAction) {
      actor.currentAction.crossFadeTo(nextAction, 0.18, false);
    } else if (actor.currentAction && actor.currentAction !== nextAction) {
      actor.currentAction.stop();
    }

    actor.currentAction = nextAction;
    actor.currentClipKey = resolvedKey;
  }

  setSelected(housemateId) {
    for (const actor of this.actors.values()) {
      actor.selectRing.visible = actor.id === housemateId && !actor.evicted;
    }
  }

  markEvicted(housemateId) {
    const actor = this.actors.get(housemateId);
    if (!actor) return;
    actor.evicted = true;
    actor.root.visible = false;
    actor.selectRing.visible = false;
  }

  getPortraitUrl(housemateId) {
    return this.portraits.get(housemateId) || '';
  }

  getPickableRoots() {
    const list = [];
    for (const actor of this.actors.values()) {
      if (!actor.evicted && actor.root.visible) list.push(actor.model);
    }
    return list;
  }

  update(dt, speedMult = 1) {
    const step = Math.min(dt, 0.08) * Math.max(0.5, Math.min(speedMult, 3));
    for (const actor of this.actors.values()) {
      if (!actor.evicted) {
        actor.mixer.update(step);
        const diff = Math.atan2(
          Math.sin(actor.facingAngle - actor.model.rotation.y),
          Math.cos(actor.facingAngle - actor.model.rotation.y)
        );
        actor.model.rotation.y += diff * Math.min(1, dt * 10);
      }
    }
  }
}
