import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getToonGradientMap, makeToonMaterial } from './PixelShaderPipeline.js';

const CHAR_SCALE = 1.18;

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

  // Background
  ctx.fillStyle = '#181c2b';
  ctx.fillRect(0, 0, 48, 48);
  ctx.fillStyle = hm.accentColor || '#7aa2f7';
  ctx.globalAlpha = 0.25;
  ctx.fillRect(2, 2, 44, 44);
  ctx.globalAlpha = 1;

  const skin = SKIN_HEX[hm.appearance?.skin] || '#e2a57a';
  const hair = hm.appearance?.hairColor || '#2a1d17';
  const outfit = hm.appearance?.outfitColor || hm.accentColor || '#e06c75';

  // Shoulders
  ctx.fillStyle = outfit;
  ctx.fillRect(10, 34, 28, 14);
  // Neck
  ctx.fillStyle = skin;
  ctx.fillRect(20, 29, 8, 7);
  // Head
  ctx.fillStyle = skin;
  ctx.fillRect(14, 12, 20, 19);
  // Hair cap
  ctx.fillStyle = hair;
  ctx.fillRect(12, 8, 24, 9);
  ctx.fillRect(12, 12, 4, 10);
  ctx.fillRect(32, 12, 4, 10);
  // Eyes
  ctx.fillStyle = '#111827';
  ctx.fillRect(18, 20, 3, 4);
  ctx.fillRect(27, 20, 3, 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(18, 20, 1, 1);
  ctx.fillRect(27, 20, 1, 1);
  // Mouth
  ctx.fillStyle = '#7f3b3b';
  ctx.fillRect(21, 26, 6, 2);

  // Accent frame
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

/**
 * Convert loaded GLB materials to 3-band MeshToonMaterial while preserving
 * textures (eyes, eyebrows, alpha-card hair), alpha clipping, and exact colors.
 */
function convertSingleMaterial(srcMat, gradientMap) {
  if (!srcMat) return srcMat;
  const name = (srcMat.name || '').toLowerCase();
  const hasMap = Boolean(srcMat.map);
  const baseColor = srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff);
  const isAlphaClip = Boolean(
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

  return new THREE.MeshToonMaterial({
    name: srcMat.name,
    color: baseColor,
    map: srcMat.map || null,
    gradientMap,
    alphaTest: isAlphaClip ? Math.max(srcMat.alphaTest || 0, 0.42) : 0,
    transparent: false,
    side: isAlphaClip ? THREE.DoubleSide : (srcMat.side ?? THREE.FrontSide)
  });
}

function applyToonMaterials(root, housemateId) {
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
      obj.material = obj.material.map((m) => convertSingleMaterial(m, gradientMap));
    } else {
      obj.material = convertSingleMaterial(obj.material, gradientMap);
    }
  });
}

export class CharacterManager3D {
  constructor(scene) {
    this.scene = scene;
    this.loader = new GLTFLoader();
    this.actors = new Map();
    this.portraits = new Map();
    this.usedRealModels = 0;
    this.usedFallbacks = 0;
  }

  async loadAll(housemates) {
    // Clear existing actors
    for (const actor of this.actors.values()) {
      this.scene.remove(actor.root);
    }
    this.actors.clear();
    this.usedRealModels = 0;
    this.usedFallbacks = 0;

    await Promise.all(housemates.map((hm) => this._loadOne(hm)));
  }

  async _loadOne(hm) {
    this.portraits.set(hm.id, buildPortraitDataUrl(hm));

    const root = new THREE.Group();
    root.name = `Housemate_${hm.id}`;
    root.userData.housemateId = hm.id;

    let gltf = null;
    let isReal = false;
    try {
      gltf = await this.loader.loadAsync(`./models/${hm.id}.glb`);
      isReal = true;
      this.usedRealModels++;
    } catch (err) {
      console.warn(`[CharacterManager3D] Failed to load ./models/${hm.id}.glb, using procedural fallback:`, err);
      gltf = buildProceduralCharacter(hm);
      this.usedFallbacks++;
    }

    const model = gltf.scene;
    model.scale.setScalar(CHAR_SCALE);
    applyToonMaterials(model, hm.id);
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

    // Animation mixer & action clips
    const mixer = new THREE.AnimationMixer(model);
    const clips = new Map();
    for (const clip of gltf.animations || []) {
      const key = clip.name.toLowerCase().trim();
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      clips.set(key, action);
    }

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
    this.playAnimation(hm.id, 'idle', true);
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
        // Smoothly interpolate facing angle
        const diff = Math.atan2(
          Math.sin(actor.facingAngle - actor.model.rotation.y),
          Math.cos(actor.facingAngle - actor.model.rotation.y)
        );
        actor.model.rotation.y += diff * Math.min(1, dt * 10);
      }
    }
  }
}
