import * as THREE from 'three';
import { MAP_COLS, MAP_ROWS, MAP_ORIGIN_COLS } from '../data/rooms.js';
import { TILE_WORLD } from './HouseBuilder3D.js';

function copyCameraState(s) {
  return { tx: s.tx, ty: s.ty, tz: s.tz, viewSize: s.viewSize, yaw: s.yaw || 0 };
}

const UP = new THREE.Vector3(0, 1, 0);
const DRAG_THRESHOLD = 5;
const HALF_X = (MAP_ORIGIN_COLS / 2 - 1) * TILE_WORLD;
const MAX_X = (MAP_COLS - MAP_ORIGIN_COLS / 2 - 1) * TILE_WORLD;
const HALF_Z = (MAP_ROWS / 2 - 1) * TILE_WORLD;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function cameraOffset(base, yaw, out = new THREE.Vector3()) {
  return out.copy(base).applyAxisAngle(UP, yaw || 0);
}

function basis(base, yaw) {
  const toward = cameraOffset(base, yaw).normalize();
  const right = new THREE.Vector3().crossVectors(UP, toward).normalize();
  const up = new THREE.Vector3().crossVectors(toward, right).normalize();
  const back = new THREE.Vector3(toward.x, 0, toward.z).normalize();
  const forward = back.clone().negate();
  return { toward, right, up, forward };
}

export function normalizeYaw(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/** Attach interactive camera controls to both shader canvases. */
export class CameraControls3D {
  constructor(renderer, baseOffset, pick) {
    this.r = renderer;
    this.base = baseOffset;
    this.pick = pick;
    this.mount = renderer.mountEl;
    this.keys = new Set();
    this.pointers = new Map();
    this.gesture = null;
    this.goal = null;
    this.active = false;
    this.listeners = [];

    this._on(this.mount, 'pointerdown', (e) => this._down(e));
    this._on(window, 'pointermove', (e) => this._move(e));
    this._on(window, 'pointerup', (e) => this._up(e));
    this._on(window, 'pointercancel', (e) => this._cancel(e));
    this._on(this.mount, 'lostpointercapture', () => {});
    this._on(this.mount, 'wheel', (e) => this._wheel(e), { passive: false });
    this._on(this.mount, 'contextmenu', (e) => {
      if (e.target.tagName === 'CANVAS') e.preventDefault();
    });
    this._on(this.mount, 'mousedown', (e) => {
      if (e.button === 1 && e.target.tagName === 'CANVAS') e.preventDefault();
    });
    this._on(window, 'keydown', (e) => this._keyDown(e));
    this._on(window, 'keyup', (e) => this.keys.delete(this._key(e)));
    this._on(window, 'blur', () => {
      this.keys.clear();
      this._endAll();
    });
  }

  _on(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this.listeners.push(() => target.removeEventListener(type, fn, opts));
  }

  dispose() {
    for (const off of this.listeners) off();
    this.listeners = [];
    this.keys.clear();
  }

  limits() {
    const preset = this.r.cameraPresets[this.r.cameraMode] || this.r.cameraPresets.all;
    return this.r.cameraMode === 'all'
      ? { min: 1.4, max: preset.viewSize * 1.3 }
      : { min: 1.4, max: Math.min(preset.viewSize * 1.6, 12) };
  }

  /** Cancel free movement before an animated switch to a preset. */
  reset() {
    this.goal = null;
    this.active = false;
    this.pointers.clear();
    this.gesture = null;
    this.mount.classList.remove('camera-dragging');
  }

  _begin() {
    const r = this.r;
    if (!this.active || !this.goal) {
      if (r.camTween) {
        r.camTween.kill();
        r.camTween = null;
      }
      this.goal = copyCameraState(r.camState);
      this.active = true;
    }
    return this.goal;
  }

  _clamp(s) {
    s.tx = clamp(s.tx, -HALF_X, MAX_X);
    s.tz = clamp(s.tz, -HALF_Z, HALF_Z);
    const lim = this.limits();
    s.viewSize = clamp(s.viewSize, lim.min, lim.max);
  }

  zoomAt(factor, clientX = null, clientY = null) {
    const r = this.r;
    const rect = this.mount.getBoundingClientRect();
    const g = this._begin();
    const lim = this.limits();
    const next = clamp(g.viewSize * factor, lim.min, lim.max);
    if (clientX !== null && clientY !== null && rect.width && rect.height) {
      const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
      const b = basis(this.base, g.yaw);
      // Preserve the point on the horizontal focus plane that lies under the cursor.
      const offset = b.right.clone().multiplyScalar(nx * g.viewSize * (rect.width / rect.height))
        .addScaledVector(b.up, ny * g.viewSize);
      offset.addScaledVector(b.toward, -offset.y / b.toward.y);
      const k = 1 - next / g.viewSize;
      g.tx += offset.x * k;
      g.tz += offset.z * k;
    }
    g.viewSize = next;
    this._clamp(g);
  }

  /** Pan content by a screen-space drag in CSS pixels. */
  panPixels(dx, dy) {
    const g = this._begin();
    const h = this.mount.clientHeight || 540;
    const b = basis(this.base, g.yaw);
    const units = (2 * g.viewSize) / h;
    const vertical = Math.max(0.2, b.forward.dot(b.up));
    g.tx += -b.right.x * dx * units + (b.forward.x * dy * units) / vertical;
    g.tz += -b.right.z * dx * units + (b.forward.z * dy * units) / vertical;
    this._clamp(g);
  }

  rotate(delta) {
    const g = this._begin();
    g.yaw += delta;
  }

  rotateStep(direction) {
    const g = this._begin();
    const step = Math.PI / 2;
    const current = g.yaw / step;
    // Snap to the next quarter-turn, even when starting between two steps.
    const next = direction > 0
      ? Math.floor(current + 1e-4) + 1
      : Math.ceil(current - 1e-4) - 1;
    g.yaw = next * step;
  }

  _wheel(e) {
    if (!this.r.camera) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? (this.mount.clientHeight || 540) : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    // Trackpad two-finger swipes report horizontal movement; Shift+wheel also pans.
    if (!e.ctrlKey && (Math.abs(dx) > 0.5 || e.shiftKey)) {
      this.panPixels(-dx, -dy);
      return;
    }
    // Trackpad pinch gestures arrive as wheel events with ctrlKey set.
    const sensitivity = e.ctrlKey ? 0.01 : 0.0016;
    const delta = clamp(dy, -240, 240);
    this.zoomAt(Math.exp(delta * sensitivity), e.clientX, e.clientY);
  }

  _touchPair() {
    const p = [...this.pointers.values()];
    if (p.length < 2) return null;
    return {
      x: (p[0].x + p[1].x) / 2,
      y: (p[0].y + p[1].y) / 2,
      dist: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y)
    };
  }

  _down(e) {
    if (!e.target || e.target.tagName !== 'CANVAS') return;
    if (document.activeElement && document.activeElement !== document.body &&
        document.activeElement.matches?.('input, textarea, select, button, summary')) {
      document.activeElement.blur();
    }

    if (e.pointerType === 'touch') {
      e.preventDefault();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { this.mount.setPointerCapture(e.pointerId); } catch {}
      if (this.pointers.size === 1) {
        this.gesture = {
          id: e.pointerId, button: 0, startX: e.clientX, startY: e.clientY,
          lastX: e.clientX, lastY: e.clientY, mode: 'pan', dragged: false,
          hit: this.pick(e.clientX, e.clientY), touch: true
        };
      } else if (this.pointers.size >= 2) {
        this.gesture = { id: null, mode: 'pinch', dragged: true, touch: true, pair: this._touchPair() };
        this.mount.classList.add('camera-dragging');
      }
      return;
    }

    if (this.gesture) return;
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    e.preventDefault();
    const rotate = e.shiftKey || e.altKey || e.ctrlKey || e.metaKey;
    const hit = e.button === 0 ? this.pick(e.clientX, e.clientY) : null;
    const mode = rotate ? 'rotate' : (e.button === 0 && hit ? 'pick' : 'pan');
    this.gesture = {
      id: e.pointerId, button: e.button,
      startX: e.clientX, startY: e.clientY,
      lastX: e.clientX, lastY: e.clientY,
      mode, dragged: false, hit, touch: false, rotate
    };
    try { e.target.setPointerCapture(e.pointerId); } catch {}
  }

  _move(e) {
    const g = this.gesture;
    if (!g) return;
    if (e.pointerType === 'touch' && this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.mode === 'pinch') {
        const pair = this._touchPair();
        if (pair && g.pair) {
          this.panPixels(pair.x - g.pair.x, pair.y - g.pair.y);
          if (pair.dist > 0 && g.pair.dist > 0 && Math.abs(pair.dist - g.pair.dist) > 0.01) {
            this.zoomAt(g.pair.dist / pair.dist, pair.x, pair.y);
          }
          g.pair = pair;
        }
        return;
      }
    }
    if (e.pointerId !== g.id) return;
    if (!g.dragged) {
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < DRAG_THRESHOLD) return;
      g.dragged = true;
    }
    const dx = e.clientX - g.lastX;
    const dy = e.clientY - g.lastY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    if (g.mode === 'pan') {
      this.mount.classList.add('camera-dragging');
      this.panPixels(dx, dy);
    } else if (g.mode === 'rotate') {
      this.mount.classList.add('camera-dragging');
      this.rotate(-dx * 0.008);
    }
  }

  _up(e) {
    const g = this.gesture;
    if (!g) return;
    if (e.pointerType === 'touch') {
      this.pointers.delete(e.pointerId);
      if (g.mode === 'pinch') {
        // Keep the remaining finger from selecting anything after a pinch.
        if (this.pointers.size === 0) this._endAll();
        else {
          const p = [...this.pointers.entries()][0];
          this.gesture = {
            id: p[0], button: 0, startX: p[1].x, startY: p[1].y,
            lastX: p[1].x, lastY: p[1].y, mode: 'pan', dragged: true,
            hit: null, touch: true
          };
        }
        return;
      }
    }
    if (e.pointerId !== g.id) return;
    const moved = Math.hypot(e.clientX - g.startX, e.clientY - g.startY) >= DRAG_THRESHOLD;
    if (!g.dragged && !moved && g.button === 0 && !g.rotate && g.hit && this.r.onSelectHousemate) {
      this.r.onSelectHousemate(g.hit);
    }
    this._endAll();
  }

  _cancel(e) {
    if (e.pointerType === 'touch') this.pointers.delete(e.pointerId);
    if (!this.gesture || this.gesture.id === e.pointerId || e.pointerType === 'touch') this._endAll();
  }

  _endAll() {
    this.gesture = null;
    this.pointers.clear();
    this.mount.classList.remove('camera-dragging');
  }

  _key(e) {
    const k = (e.key || '').toLowerCase();
    if (k === '+' || k === '=' || e.code === 'NumpadAdd') return '+';
    if (k === '-' || k === '_' || e.code === 'NumpadSubtract') return '-';
    return k;
  }

  _blocked(e) {
    const t = e.target;
    if (t && (t.isContentEditable || t.closest?.('input, textarea, select, [contenteditable="true"], [role="textbox"]'))) return true;
    if (document.querySelector('.modal-backdrop:not(.hidden)')) return true;
    return false;
  }

  _keyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || this._blocked(e)) {
      return;
    }
    const k = this._key(e);
    if (k === 'r') {
      e.preventDefault();
      if (!e.repeat) {
        this.keys.clear();
        this.r.setCameraMode(this.r.cameraMode);
      }
      return;
    }
    if (k === '[' || k === ']' || ((k === 'q' || k === 'e') && e.shiftKey)) {
      e.preventDefault();
      if (!e.repeat) this.rotateStep(k === '[' || k === 'q' ? -1 : 1);
      return;
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'q', 'e', '+', '-'].includes(k)) {
      e.preventDefault();
      this.keys.add(k);
    }
  }

  update(dt) {
    const r = this.r;
    const step = Math.min(Math.max(dt, 0), 0.1);
    if (document.querySelector('.modal-backdrop:not(.hidden)')) this.keys.clear();
    if (this.keys.size && step > 0) {
      const has = (...ks) => ks.some((k) => this.keys.has(k));
      const x = (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0);
      const y = (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0);
      if (x || y) {
        const g = this._begin();
        const b = basis(this.base, g.yaw);
        const len = Math.hypot(x, y);
        const speed = g.viewSize * 1.25 * step;
        g.tx += ((b.right.x * x + b.forward.x * y) / len) * speed;
        g.tz += ((b.right.z * x + b.forward.z * y) / len) * speed;
        this._clamp(g);
      }
      const rot = (this.keys.has('e') ? 1 : 0) - (this.keys.has('q') ? 1 : 0);
      if (rot) this.rotate(rot * 1.65 * step);
      const zoom = (this.keys.has('-') ? 1 : 0) - (this.keys.has('+') ? 1 : 0);
      if (zoom) this.zoomAt(Math.exp(zoom * 1.5 * step));
    }

    if (!this.active || !this.goal) return;
    const s = r.camState;
    const g = this.goal;
    // All components share one damping factor, preserving the cursor anchor during zoom.
    const alpha = 1 - Math.exp(-16 * Math.min(Math.max(dt, 0), 0.25));
    let done = true;
    for (const key of ['tx', 'ty', 'tz', 'viewSize', 'yaw']) {
      const d = g[key] - s[key];
      if (Math.abs(d) < 0.0005) s[key] = g[key];
      else {
        s[key] += d * alpha;
        done = false;
      }
    }
    if (done) {
      // Keep the goal while active so subsequent input continues from it.
      this.goal = copyCameraState(s);
    }
  }
}
