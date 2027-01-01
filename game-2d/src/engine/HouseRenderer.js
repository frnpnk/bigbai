import { Application, Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import gsap from 'gsap';
import {
  TILE_SIZE,
  WORLD_WIDTH,
  WORLD_HEIGHT,
  ROOMS,
  ROOM_LIST,
  tileToWorld,
  buildWaypoints
} from '../data/rooms.js';
import { ANIMATION_CLIPS } from '../data/sprites.js';
import { createHouseBaseTexture, createPoolFrames } from './PixelArt.js';
import { buildCharacterSprites, buildEmoteTextures } from './SpriteFactory.js';
import { loadAllCustomSprites, resolveCustomClip } from './CustomSpriteLoader.js';
import { STAGE_W, STAGE_H, ROOM_STAGE_SLOTS, createRoomStageBackdrops } from './RoomStageBackdrops.js';

export class HouseRenderer {
  constructor(mountEl, onSelectHousemate, onSelectRoom) {
    this.mountEl = mountEl;
    this.onSelectHousemate = onSelectHousemate;
    this.onSelectRoom = onSelectRoom;
    this.app = null;

    // Mode: 'all' (overview) or roomId ('living_room', 'kitchen', 'diary_room', 'hallway', 'bedroom', 'garden')
    this.cameraMode = 'all';

    // Overview entities
    this.actors = new Map();
    this.spriteBundles = new Map();
    this.hallwayFrames = new Map();
    this.emoteTextures = {};

    // Custom 256x256 PNG sprite registry: Map<housemateId, { isCustom, frameWidth, frameHeight, anchorY, actions }>
    this.customSprites = new Map();

    // Room Cam close-up stage entities
    this.roomBackdrops = {};
    this.roomStageActors = new Map();
    this.latestHousemates = [];

    this.selectedId = null;
    this.nightVision = false;
    this.currentPhase = 'Morning';
    this.speedMultiplier = 1;
    this.elapsed = 0;
  }

  async init(housemates) {
    this.latestHousemates = housemates;

    // Load any custom 256x256 PNG sprite sheets from public/sprites/
    this.customSprites = await loadAllCustomSprites();

    this.app = new Application();
    await this.app.init({
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT,
      antialias: false,
      roundPixels: true,
      backgroundColor: 0x0d1018,
      resolution: 1
    });

    this.mountEl.innerHTML = '';
    this.app.canvas.classList.add('pixel-canvas');
    this.mountEl.appendChild(this.app.canvas);

    this.emoteTextures = buildEmoteTextures();

    // =========================================================================
    // CONTAINER 1: OVERVIEW (ALL CAMS — 704x448)
    // =========================================================================
    this.overviewContainer = new Container();
    this.app.stage.addChild(this.overviewContainer);

    const baseTex = createHouseBaseTexture();
    const baseSprite = new Sprite(baseTex);
    this.overviewContainer.addChild(baseSprite);

    this.poolFrames = createPoolFrames();
    this.poolSprite = new Sprite(this.poolFrames[0]);
    this.poolSprite.x = 29 * TILE_SIZE;
    this.poolSprite.y = 19 * TILE_SIZE + 12;
    this.overviewContainer.addChild(this.poolSprite);

    this.ambientLayer = new Container();
    this.overviewContainer.addChild(this.ambientLayer);

    this.tvGlow = new Graphics();
    this.tvGlow.rect(5 * TILE_SIZE + 4, 1 * TILE_SIZE + 13, 56, 15).fill({ color: 0x60a5fa, alpha: 0.25 });
    this.ambientLayer.addChild(this.tvGlow);

    this.recLight = new Graphics();
    this.recLight.rect(39 * TILE_SIZE + 15, 8 * TILE_SIZE + 7, 3, 3).fill({ color: 0xff2a4a });
    this.ambientLayer.addChild(this.recLight);

    // Clickable room labels in Overview to jump directly into that room's CCTV Cam!
    const labelStyle = new TextStyle({
      fontFamily: 'monospace',
      fontSize: 9,
      fontWeight: 'bold',
      fill: '#f1f5f9',
      letterSpacing: 1
    });
    for (const room of ROOM_LIST) {
      const tag = new Container();
      const bg = new Graphics();
      const label = new Text({ text: room.name.toUpperCase() + ' ▸', style: labelStyle });
      const padX = 5;
      bg.roundRect(0, 0, label.width + padX * 2, 13, 2).fill({ color: 0x0f172a, alpha: 0.84 });
      bg.rect(0, 0, 2, 13).fill({ color: room.color });
      label.x = padX;
      label.y = 1;
      tag.addChild(bg, label);
      tag.x = room.bounds.x * TILE_SIZE + 4;
      tag.y = room.bounds.y * TILE_SIZE + 4;
      tag.eventMode = 'static';
      tag.cursor = 'pointer';
      tag.on('pointerdown', () => {
        if (this.onSelectRoom) this.onSelectRoom(room.id);
      });
      this.ambientLayer.addChild(tag);
    }

    this.actorLayer = new Container();
    this.actorLayer.sortableChildren = true;
    this.overviewContainer.addChild(this.actorLayer);

    this.captionLayer = new Container();
    this.overviewContainer.addChild(this.captionLayer);

    // =========================================================================
    // CONTAINER 2: ROOM CCTV CAM CLOSE-UP STAGE (960x540, 256px characters)
    // =========================================================================
    this.roomCamContainer = new Container();
    this.roomCamContainer.visible = false;
    this.app.stage.addChild(this.roomCamContainer);

    this.roomBackdrops = createRoomStageBackdrops();
    this.roomBackdropSprite = new Sprite(this.roomBackdrops.living_room);
    this.roomBackdropSprite.width = STAGE_W;
    this.roomBackdropSprite.height = STAGE_H;
    this.roomCamContainer.addChild(this.roomBackdropSprite);

    this.roomStageActorLayer = new Container();
    this.roomStageActorLayer.sortableChildren = true;
    this.roomCamContainer.addChild(this.roomStageActorLayer);

    this.roomStageCaptionLayer = new Container();
    this.roomCamContainer.addChild(this.roomStageCaptionLayer);

    // Shared Lighting / Night-Vision overlay above both modes
    this.lightingOverlay = new Graphics();
    this.lightingOverlay.eventMode = 'none';
    this.app.stage.addChild(this.lightingOverlay);

    this.setupHousemates(housemates);

    // Main animation ticker
    this.app.ticker.add((ticker) => {
      const dt = ticker.deltaMS / 1000;
      this.elapsed += dt;

      if (this.cameraMode === 'all') {
        const poolIdx = Math.floor(this.elapsed * 2.5) % this.poolFrames.length;
        this.poolSprite.texture = this.poolFrames[poolIdx];
        this.recLight.visible = Math.floor(this.elapsed * 2.2) % 2 === 0;
        this.tvGlow.alpha = 0.16 + Math.sin(this.elapsed * 5.2) * 0.08;

        for (const actor of this.actors.values()) {
          if (!actor.container.visible) continue;
          const clip = ANIMATION_CLIPS[actor.clipName] || ANIMATION_CLIPS.idle;
          actor.animTimer += dt * clip.fps;
          const frames = actor.bundle.animations[actor.clipName] || actor.bundle.animations.idle;
          const fIdx = Math.floor(actor.animTimer) % frames.length;
          actor.sprite.texture = frames[fIdx];
          actor.container.zIndex = Math.round(actor.container.y);
        }
      } else {
        // Animate close-up 256px Room Cam characters
        for (const stActor of this.roomStageActors.values()) {
          if (!stActor.container.visible) continue;
          const overviewActor = this.actors.get(stActor.id);
          const clipName = overviewActor ? overviewActor.clipName : 'idle';
          const customEntry = this.customSprites.get(stActor.id);
          const customClip = resolveCustomClip(customEntry, clipName);

          if (customClip && customClip.textures.length > 0) {
            stActor.animTimer += dt * (customClip.fps || 6);
            const fIdx = Math.floor(stActor.animTimer) % customClip.textures.length;
            stActor.sprite.texture = customClip.textures[fIdx];
            const scaleTo256 = 256 / (customClip.frameHeight || 256);
            stActor.sprite.anchor.set(0.5, customEntry.anchorY ?? 0.92);
            stActor.sprite.scale.set(stActor.facing * scaleTo256, scaleTo256);
          } else {
            // Fallback to built-in 16x28 procedural pixel sprite scaled 8x nearest-neighbour (~224px tall)
            const clip = ANIMATION_CLIPS[clipName] || ANIMATION_CLIPS.idle;
            stActor.animTimer += dt * clip.fps;
            const frames = stActor.bundle.animations[clipName] || stActor.bundle.animations.idle;
            const fIdx = Math.floor(stActor.animTimer) % frames.length;
            stActor.sprite.texture = frames[fIdx];
            stActor.sprite.anchor.set(0.5, 1.0);
            stActor.sprite.scale.set(stActor.facing * 8, 8);
          }
          stActor.container.zIndex = Math.round(stActor.container.y);
        }
      }
    });

    this.updateLighting();
  }

  /**
   * Switch between 'all' (Overview 704x448) and a specific roomId (Close-up CCTV 960x540).
   */
  setCameraMode(mode) {
    this.cameraMode = mode || 'all';
    if (this.cameraMode === 'all') {
      this.overviewContainer.visible = true;
      this.roomCamContainer.visible = false;
      this.app.renderer.resize(WORLD_WIDTH, WORLD_HEIGHT);
    } else {
      this.overviewContainer.visible = false;
      this.roomCamContainer.visible = true;
      this.app.renderer.resize(STAGE_W, STAGE_H);
      const tex = this.roomBackdrops[this.cameraMode] || this.roomBackdrops.living_room;
      this.roomBackdropSprite.texture = tex;
      this.roomBackdropSprite.width = STAGE_W;
      this.roomBackdropSprite.height = STAGE_H;
      for (const st of this.roomStageActors.values()) {
        if (st.captionContainer) {
          gsap.killTweensOf(st.captionContainer);
          this.roomStageCaptionLayer.removeChild(st.captionContainer);
          st.captionContainer.destroy({ children: true });
          st.captionContainer = null;
        }
        if (st.captionTimeout) {
          clearTimeout(st.captionTimeout);
          st.captionTimeout = null;
        }
        gsap.killTweensOf(st.emoteSprite);
        st.emoteSprite.visible = false;
      }
      this.syncRoomStageActors(false);
    }
    this.updateLighting();
  }

  /**
   * Hot-load or replace a custom 256x256 PNG strip for a housemate + action at runtime.
   */
  setCustomSpriteStrip(housemateId, actionKey, strip, anchorY = 0.92) {
    let entry = this.customSprites.get(housemateId);
    if (!entry) {
      entry = {
        isCustom: true,
        frameWidth: strip.frameWidth,
        frameHeight: strip.frameHeight,
        anchorY,
        actions: {}
      };
      this.customSprites.set(housemateId, entry);
    }
    entry.anchorY = anchorY;
    entry.actions[actionKey] = strip;

    // Update badge on stage actor if present
    const stActor = this.roomStageActors.get(housemateId);
    if (stActor && stActor.customTag) {
      stActor.customTag.visible = true;
    }
  }

  getCustomSpriteSummary() {
    const out = {};
    for (const [id, entry] of this.customSprites.entries()) {
      out[id] = Object.keys(entry.actions);
    }
    return out;
  }

  setupHousemates(housemates) {
    this.latestHousemates = housemates;
    this.actorLayer.removeChildren();
    this.captionLayer.removeChildren();
    this.roomStageActorLayer.removeChildren();
    this.roomStageCaptionLayer.removeChildren();

    for (const frame of this.hallwayFrames.values()) {
      frame.container.destroy({ children: true });
    }
    this.hallwayFrames.clear();
    this.actors.clear();
    this.roomStageActors.clear();
    this.spriteBundles.clear();

    const nameStyle = new TextStyle({
      fontFamily: 'monospace',
      fontSize: 8,
      fontWeight: 'bold',
      fill: '#ffffff'
    });

    const stageNameStyle = new TextStyle({
      fontFamily: 'monospace',
      fontSize: 13,
      fontWeight: 'bold',
      fill: '#ffffff'
    });

    const customBadgeStyle = new TextStyle({
      fontFamily: 'monospace',
      fontSize: 10,
      fontWeight: 'bold',
      fill: '#fde047'
    });

    housemates.forEach((hm, idx) => {
      const bundle = buildCharacterSprites(hm);
      this.spriteBundles.set(hm.id, bundle);

      // Framed mini portrait along Hallway north wall
      const frameC = new Container();
      const fx = (10.5 + idx * 1.85) * TILE_SIZE;
      const fy = 12 * TILE_SIZE - 4;
      const border = new Graphics();
      border.rect(-1, -1, 14, 14).fill({ color: 0xd4a359 });
      border.rect(0, 0, 12, 12).fill({ color: 0x1e2235 });
      const mini = new Sprite(bundle.portraitMiniTexture);
      mini.width = 12;
      mini.height = 12;
      const xMark = new Graphics();
      xMark.moveTo(1, 1).lineTo(11, 11).stroke({ width: 2, color: 0xef4444 });
      xMark.moveTo(11, 1).lineTo(1, 11).stroke({ width: 2, color: 0xef4444 });
      xMark.visible = hm.evicted;
      frameC.addChild(border, mini, xMark);
      frameC.x = Math.round(fx);
      frameC.y = Math.round(fy);
      this.ambientLayer.addChild(frameC);
      this.hallwayFrames.set(hm.id, { container: frameC, xMark, mini });

      // --- OVERVIEW ACTOR ---
      const container = new Container();
      container.eventMode = 'static';
      container.cursor = 'pointer';
      container.on('pointerdown', () => {
        this.setSelected(hm.id);
        if (this.onSelectHousemate) this.onSelectHousemate(hm.id);
      });

      const ring = new Graphics();
      ring.ellipse(0, -1, 10, 4).stroke({ width: 1.5, color: 0xfacc15 });
      ring.visible = false;

      const sprite = new Sprite(bundle.animations.idle[0]);
      sprite.anchor.set(0.5, 1.0);

      const nameText = new Text({ text: hm.name, style: nameStyle });
      nameText.anchor.set(0.5, 0);
      const nameBg = new Graphics();
      nameBg
        .roundRect(-nameText.width / 2 - 3, 1, nameText.width + 6, 10, 2)
        .fill({ color: 0x0f172a, alpha: 0.85 });
      nameBg.rect(-nameText.width / 2 - 3, 1, 2, 10).fill({ color: hm.accentColor });
      nameText.y = 1;

      const emoteSprite = new Sprite(this.emoteTextures.speech);
      emoteSprite.anchor.set(0.5, 1);
      emoteSprite.y = -30;
      emoteSprite.visible = false;

      container.addChild(ring, sprite, nameBg, nameText, emoteSprite);

      const spot = this.pickSpot(hm.roomId, hm.id, null);
      const pos = tileToWorld(spot.col, spot.row);
      container.x = pos.x;
      container.y = pos.y;
      sprite.scale.x = spot.facing || 1;
      container.visible = !hm.evicted;

      this.actorLayer.addChild(container);

      this.actors.set(hm.id, {
        id: hm.id,
        container,
        sprite,
        ring,
        emoteSprite,
        bundle,
        roomId: hm.roomId,
        spotId: spot.id,
        clipName: spot.pose || 'idle',
        animTimer: Math.random() * 4,
        tween: null,
        captionContainer: null,
        captionTimeout: null
      });

      // --- ROOM CAM CLOSE-UP 256px STAGE ACTOR ---
      const stContainer = new Container();
      stContainer.eventMode = 'static';
      stContainer.cursor = 'pointer';
      stContainer.visible = false;
      stContainer.on('pointerdown', () => {
        this.setSelected(hm.id);
        if (this.onSelectHousemate) this.onSelectHousemate(hm.id);
      });

      const stRing = new Graphics();
      stRing.ellipse(0, 0, 56, 16).stroke({ width: 3, color: 0xfacc15 });
      stRing.visible = false;

      const stSprite = new Sprite(bundle.animations.idle[0]);
      stSprite.anchor.set(0.5, 1.0);

      const stName = new Text({ text: hm.name.toUpperCase(), style: stageNameStyle });
      stName.anchor.set(0.5, 0);
      const stNameBg = new Graphics();
      stNameBg
        .roundRect(-stName.width / 2 - 10, 6, stName.width + 20, 22, 4)
        .fill({ color: 0x0b1020, alpha: 0.9 });
      stNameBg.rect(-stName.width / 2 - 10, 6, 4, 22).fill({ color: hm.accentColor });
      stName.y = 9;

      const customTag = new Text({ text: '256px PNG', style: customBadgeStyle });
      customTag.anchor.set(0.5, 0);
      customTag.y = 30;
      customTag.visible = this.customSprites.has(hm.id);

      const stEmote = new Sprite(this.emoteTextures.speech);
      stEmote.anchor.set(0.5, 1);
      stEmote.scale.set(3, 3); // 48x48 crisp pixel emote bubble
      stEmote.y = -242;
      stEmote.visible = false;

      stContainer.addChild(stRing, stSprite, stNameBg, stName, customTag, stEmote);
      this.roomStageActorLayer.addChild(stContainer);

      this.roomStageActors.set(hm.id, {
        id: hm.id,
        container: stContainer,
        sprite: stSprite,
        ring: stRing,
        emoteSprite: stEmote,
        customTag,
        bundle,
        facing: 1,
        animTimer: Math.random() * 4,
        captionContainer: null,
        captionTimeout: null
      });
    });

    if (this.cameraMode !== 'all') {
      this.syncRoomStageActors(false);
    }
  }

  /**
   * Positions all active housemates currently in this.cameraMode onto the 960x540 close-up stage.
   */
  syncRoomStageActors(animate = true) {
    if (this.cameraMode === 'all') return;
    const roomId = this.cameraMode;
    const slots = ROOM_STAGE_SLOTS[roomId] || ROOM_STAGE_SLOTS.living_room;
    const present = [];

    for (const actor of this.actors.values()) {
      const hm = this.latestHousemates.find((h) => h.id === actor.id);
      const isPresent = actor.container.visible && !hm?.evicted && actor.roomId === roomId;
      const stActor = this.roomStageActors.get(actor.id);
      if (!stActor) continue;
      if (isPresent) {
        present.push(stActor);
      } else {
        stActor.container.visible = false;
      }
    }

    present.forEach((stActor, idx) => {
      const slot = slots[idx % slots.length];
      const wasHidden = !stActor.container.visible;
      stActor.container.visible = true;
      stActor.facing = slot.facing || 1;
      if (animate && wasHidden) {
        stActor.container.x = slot.x < STAGE_W / 2 ? -90 : STAGE_W + 90;
        stActor.container.y = slot.y;
        gsap.to(stActor.container, { x: slot.x, y: slot.y, duration: 0.65, ease: 'power2.out' });
      } else if (animate) {
        gsap.to(stActor.container, { x: slot.x, y: slot.y, duration: 0.45, ease: 'power2.out' });
      } else {
        stActor.container.x = slot.x;
        stActor.container.y = slot.y;
      }
    });
  }

  getPortraitUrl(housemateId) {
    return this.spriteBundles.get(housemateId)?.portraitDataUrl || '';
  }

  setSelected(housemateId) {
    this.selectedId = housemateId;
    for (const [id, actor] of this.actors.entries()) {
      actor.ring.visible = id === housemateId;
    }
    for (const [id, stActor] of this.roomStageActors.entries()) {
      stActor.ring.visible = id === housemateId;
    }
  }

  setSpeed(mult) {
    this.speedMultiplier = mult;
  }

  setPhase(phase) {
    this.currentPhase = phase;
    this.updateLighting();
  }

  setNightVision(enabled) {
    this.nightVision = enabled;
    this.updateLighting();
  }

  updateLighting() {
    if (!this.lightingOverlay) return;
    const w = this.cameraMode === 'all' ? WORLD_WIDTH : STAGE_W;
    const h = this.cameraMode === 'all' ? WORLD_HEIGHT : STAGE_H;
    this.lightingOverlay.clear();
    if (this.nightVision) {
      this.lightingOverlay.rect(0, 0, w, h).fill({ color: 0x064e3b, alpha: 0.34 });
      this.lightingOverlay.rect(0, 0, w, h).fill({ color: 0x22c55e, alpha: 0.12 });
    } else if (this.currentPhase === 'Night') {
      this.lightingOverlay.rect(0, 0, w, h).fill({ color: 0x090f26, alpha: 0.42 });
    } else if (this.currentPhase === 'Evening') {
      this.lightingOverlay.rect(0, 0, w, h).fill({ color: 0x451a03, alpha: 0.14 });
    }
  }

  pickSpot(roomId, actorId, preferredPose = null, forcedSpotId = null) {
    const room = ROOMS[roomId] || ROOMS.living_room;
    if (forcedSpotId) {
      const exact = room.spots.find((s) => s.id === forcedSpotId);
      if (exact) return exact;
    }
    const occupied = new Set();
    for (const a of this.actors.values()) {
      if (a.id !== actorId && a.roomId === roomId && a.container.visible) {
        occupied.add(a.spotId);
      }
    }
    const free = room.spots.filter((s) => !occupied.has(s.id));
    const pool = free.length > 0 ? free : room.spots;
    if (preferredPose) {
      const match = pool.find((s) => s.pose === preferredPose);
      if (match) return match;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  moveAndAct({ agent, fromRoomId, toRoomId, actionDef, speech, spotId }) {
    const actor = this.actors.get(agent.id);
    if (!actor || agent.evicted) return;

    if (actor.tween) {
      actor.tween.kill();
      actor.tween = null;
    }

    const desiredPose = actionDef.animation === 'sleep'
      ? 'sleep'
      : actionDef.animation === 'cook'
      ? 'cook'
      : actionDef.animation === 'sit'
      ? 'sit'
      : null;

    const spot = this.pickSpot(toRoomId, agent.id, desiredPose, spotId);
    actor.roomId = toRoomId;
    actor.spotId = spot.id;

    // Sync Room Cam close-up stage immediately if viewing either room
    if (this.cameraMode !== 'all') {
      this.syncRoomStageActors(true);
      if (this.cameraMode === toRoomId) {
        const stActor = this.roomStageActors.get(agent.id);
        if (stActor) {
          this.showStageEmote(stActor, actionDef.emote || 'star');
          this.showStageCaption(stActor, agent, actionDef, speech);
        }
      }
    }

    const targetPos = tileToWorld(spot.col, spot.row);
    const waypoints = buildWaypoints(fromRoomId, { x: actor.container.x, y: actor.container.y }, toRoomId, targetPos);

    const tl = gsap.timeline({
      onComplete: () => {
        actor.clipName = actionDef.animation || 'interact';
        actor.sprite.scale.x = spot.facing || 1;
        this.showEmote(actor, actionDef.emote || 'star');
        this.showCaption(actor, agent, actionDef, speech);
      }
    });

    const basePxPerSec = 115 * Math.min(2.2, this.speedMultiplier);
    let prevX = actor.container.x;
    let prevY = actor.container.y;

    for (const pt of waypoints) {
      const dist = Math.hypot(pt.x - prevX, pt.y - prevY);
      if (dist < 2) continue;
      const dur = Math.max(0.18, dist / basePxPerSec);
      const dx = pt.x - prevX;
      tl.add(() => {
        actor.clipName = 'walk';
        if (Math.abs(dx) > 2) actor.sprite.scale.x = dx >= 0 ? 1 : -1;
      });
      tl.to(actor.container, {
        x: pt.x,
        y: pt.y,
        duration: dur,
        ease: 'none'
      });
      prevX = pt.x;
      prevY = pt.y;
    }

    actor.tween = tl;
  }

  showEmote(actor, emoteKey) {
    const tex = this.emoteTextures[emoteKey] || this.emoteTextures.star;
    actor.emoteSprite.texture = tex;
    actor.emoteSprite.visible = true;
    actor.emoteSprite.alpha = 1;
    actor.emoteSprite.y = -29;
    gsap.killTweensOf(actor.emoteSprite);
    gsap.fromTo(
      actor.emoteSprite,
      { y: -25, alpha: 0 },
      {
        y: -33,
        alpha: 1,
        duration: 0.35,
        ease: 'back.out(2)',
        onComplete: () => {
          gsap.to(actor.emoteSprite, {
            y: -36,
            alpha: 0,
            delay: 3.2 / Math.min(2, this.speedMultiplier),
            duration: 0.4,
            onComplete: () => {
              actor.emoteSprite.visible = false;
            }
          });
        }
      }
    );
  }

  showStageEmote(stActor, emoteKey) {
    const tex = this.emoteTextures[emoteKey] || this.emoteTextures.star;
    stActor.emoteSprite.texture = tex;
    stActor.emoteSprite.visible = true;
    stActor.emoteSprite.alpha = 1;
    stActor.emoteSprite.y = -242;
    gsap.killTweensOf(stActor.emoteSprite);
    gsap.fromTo(
      stActor.emoteSprite,
      { y: -228, alpha: 0 },
      {
        y: -252,
        alpha: 1,
        duration: 0.35,
        ease: 'back.out(2)',
        onComplete: () => {
          gsap.to(stActor.emoteSprite, {
            y: -264,
            alpha: 0,
            delay: 3.6 / Math.min(2, this.speedMultiplier),
            duration: 0.45,
            onComplete: () => {
              stActor.emoteSprite.visible = false;
            }
          });
        }
      }
    );
  }

  showCaption(actor, agent, actionDef, speech) {
    for (const other of this.actors.values()) {
      if (other.captionContainer) {
        gsap.killTweensOf(other.captionContainer);
        this.captionLayer.removeChild(other.captionContainer);
        other.captionContainer.destroy({ children: true });
        other.captionContainer = null;
      }
      if (other.captionTimeout) {
        clearTimeout(other.captionTimeout);
        other.captionTimeout = null;
      }
    }

    const trimmed = speech.length > 68 ? speech.slice(0, 65) + '...' : speech;
    const labelStr = `${agent.name} [${actionDef.label}]: "${trimmed}"`;

    const style = new TextStyle({
      fontFamily: 'monospace',
      fontSize: 9,
      fill: '#f8fafc',
      wordWrap: true,
      wordWrapWidth: 195
    });
    const txt = new Text({ text: labelStr, style });
    const padX = 6;
    const padY = 4;
    const boxW = txt.width + padX * 2;
    const boxH = txt.height + padY * 2;

    const c = new Container();
    const bg = new Graphics();
    bg.roundRect(0, 0, boxW, boxH, 3).fill({ color: 0x0b1020, alpha: 0.92 });
    bg.roundRect(0, 0, boxW, boxH, 3).stroke({ width: 1, color: agent.accentColor, alpha: 0.9 });
    txt.x = padX;
    txt.y = padY;
    c.addChild(bg, txt);

    let cx = Math.round(actor.container.x - boxW / 2);
    let cy = Math.round(actor.container.y - 48 - boxH);
    cx = Math.max(8, Math.min(WORLD_WIDTH - boxW - 8, cx));
    cy = Math.max(18, Math.min(WORLD_HEIGHT - boxH - 8, cy));
    c.x = cx;
    c.y = cy;

    this.captionLayer.addChild(c);
    actor.captionContainer = c;
    gsap.fromTo(c, { alpha: 0, y: cy + 4 }, { alpha: 1, y: cy, duration: 0.25 });

    actor.captionTimeout = setTimeout(() => {
      if (actor.captionContainer === c) {
        gsap.to(c, {
          alpha: 0,
          duration: 0.35,
          onComplete: () => {
            if (actor.captionContainer === c) {
              this.captionLayer.removeChild(c);
              c.destroy({ children: true });
              actor.captionContainer = null;
            }
          }
        });
      }
    }, Math.max(2600, 5200 / this.speedMultiplier));
  }

  showStageCaption(stActor, agent, actionDef, speech) {
    for (const other of this.roomStageActors.values()) {
      if (other.captionContainer) {
        gsap.killTweensOf(other.captionContainer);
        this.roomStageCaptionLayer.removeChild(other.captionContainer);
        other.captionContainer.destroy({ children: true });
        other.captionContainer = null;
      }
      if (other.captionTimeout) {
        clearTimeout(other.captionTimeout);
        other.captionTimeout = null;
      }
    }

    const trimmed = speech.length > 105 ? speech.slice(0, 102) + '...' : speech;
    const labelStr = `${agent.name.toUpperCase()} [${actionDef.label}]: "${trimmed}"`;

    const style = new TextStyle({
      fontFamily: 'monospace',
      fontSize: 13,
      fill: '#f8fafc',
      wordWrap: true,
      wordWrapWidth: 360
    });
    const txt = new Text({ text: labelStr, style });
    const padX = 12;
    const padY = 8;
    const boxW = txt.width + padX * 2;
    const boxH = txt.height + padY * 2;

    const c = new Container();
    const bg = new Graphics();
    bg.roundRect(0, 0, boxW, boxH, 5).fill({ color: 0x0b1020, alpha: 0.93 });
    bg.roundRect(0, 0, boxW, boxH, 5).stroke({ width: 2, color: agent.accentColor, alpha: 0.95 });
    txt.x = padX;
    txt.y = padY;
    c.addChild(bg, txt);

    let cx = Math.round(stActor.container.x - boxW / 2);
    let cy = Math.round(stActor.container.y - 295 - boxH);
    cx = Math.max(16, Math.min(STAGE_W - boxW - 16, cx));
    cy = Math.max(44, Math.min(STAGE_H - boxH - 16, cy));
    c.x = cx;
    c.y = cy;

    this.roomStageCaptionLayer.addChild(c);
    stActor.captionContainer = c;
    gsap.fromTo(c, { alpha: 0, y: cy + 8 }, { alpha: 1, y: cy, duration: 0.25 });

    stActor.captionTimeout = setTimeout(() => {
      if (stActor.captionContainer === c) {
        gsap.to(c, {
          alpha: 0,
          duration: 0.35,
          onComplete: () => {
            if (stActor.captionContainer === c) {
              this.roomStageCaptionLayer.removeChild(c);
              c.destroy({ children: true });
              stActor.captionContainer = null;
            }
          }
        });
      }
    }, Math.max(3200, 6000 / this.speedMultiplier));
  }

  markEvicted(housemateId) {
    const actor = this.actors.get(housemateId);
    if (actor) {
      if (actor.tween) actor.tween.kill();
      gsap.to(actor.container, {
        alpha: 0,
        duration: 0.6,
        onComplete: () => {
          actor.container.visible = false;
        }
      });
    }
    const stActor = this.roomStageActors.get(housemateId);
    if (stActor) {
      stActor.container.visible = false;
    }
    const frame = this.hallwayFrames.get(housemateId);
    if (frame) {
      frame.xMark.visible = true;
      frame.mini.tint = 0x777777;
    }
  }
}
