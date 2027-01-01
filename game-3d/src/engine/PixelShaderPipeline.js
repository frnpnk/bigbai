import * as THREE from 'three';

/**
 * Pixel-resolution presets for the low-res 3D pixel-art render target.
 * Lower = chunkier retro pixels; Higher = sharper 3D pixel art.
 */
export const PIXEL_PRESETS = [
  { id: 'retro', label: '320×180', width: 320, height: 180 },
  { id: 'crisp', label: '400×225', width: 400, height: 225 },
  { id: 'hd_px', label: '480×270', width: 480, height: 270 }
];

let sharedGradientMap = null;

/**
 * 3-band stepped toon gradient map with NearestFilter for crisp cel-shaded bands.
 */
export function getToonGradientMap() {
  if (sharedGradientMap) return sharedGradientMap;
  const data = new Uint8Array([
    82, 82, 82, 255,     // Deep shadow band
    176, 176, 176, 255,  // Midtone band
    255, 255, 255, 255   // Highlight band
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedGradientMap = tex;
  return tex;
}

/**
 * Helper to create a 3-band pixel-toon material.
 */
export function makeToonMaterial(color, opts = {}) {
  return new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    gradientMap: getToonGradientMap(),
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide
  });
}

const POST_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAGMENT = /* glsl */ `
  precision highp float;

  uniform sampler2D tDiffuse;
  uniform sampler2D tDepth;
  uniform sampler2D tNormal;
  uniform vec2 uResolution;
  uniform float uDepthThreshold;
  uniform float uNormalThreshold;
  uniform vec3 uOutlineColor;
  uniform float uOutlineStrength;
  uniform float uNightVision;
  uniform float uTime;

  varying vec2 vUv;

  float readDepth(vec2 uv) {
    return texture2D(tDepth, uv).r;
  }

  vec3 readNormal(vec2 uv) {
    return texture2D(tNormal, uv).rgb * 2.0 - 1.0;
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    // Snap UV to exact low-res texel center for razor-sharp nearest-neighbour pixels
    vec2 pixelCoord = floor(vUv * uResolution);
    vec2 uv = (pixelCoord + 0.5) / uResolution;
    vec2 texel = 1.0 / uResolution;

    vec4 base = texture2D(tDiffuse, uv);
    vec3 color = base.rgb;

    // 4-neighbour depth & normal edge detection (1px dark pixel outline)
    float dC = readDepth(uv);
    float dL = readDepth(uv + vec2(-texel.x, 0.0));
    float dR = readDepth(uv + vec2( texel.x, 0.0));
    float dU = readDepth(uv + vec2(0.0,  texel.y));
    float dD = readDepth(uv + vec2(0.0, -texel.y));

    // Only outline the closer side of a silhouette edge so outlines stay 1px crisp
    float depthDiff = max(
      max(max(dL - dC, dR - dC), max(dU - dC, dD - dC)),
      0.0
    );
    float depthEdge = step(uDepthThreshold, depthDiff);

    vec3 nC = readNormal(uv);
    vec3 nL = readNormal(uv + vec2(-texel.x, 0.0));
    vec3 nR = readNormal(uv + vec2( texel.x, 0.0));
    vec3 nU = readNormal(uv + vec2(0.0,  texel.y));
    vec3 nD = readNormal(uv + vec2(0.0, -texel.y));

    // Directional bias (only right & down) keeps internal crease edges strictly 1px thin
    float nDiffR = length(nC - nR);
    float nDiffD = length(nC - nD);
    float normalEdge = step(uNormalThreshold, max(nDiffR, nDiffD));

    // Stronger dark ink on silhouettes, subtle crease darkening on surface corners
    float edgeMask = max(depthEdge * uOutlineStrength, normalEdge * uOutlineStrength * 0.42);
    // Avoid outlining empty background sky
    if (dC >= 0.9999) {
      edgeMask = depthEdge * uOutlineStrength * 0.85;
    }

    vec3 outlineCol = mix(color * 0.32, uOutlineColor, 0.68);
    color = mix(color, outlineCol, clamp(edgeMask, 0.0, 1.0));

    // Subtle color quantization for authentic pixel-art palette feel
    color = floor(color * 31.0 + 0.5) / 31.0;

    // Night-vision phosphor green post-process
    if (uNightVision > 0.01) {
      float lum = dot(color, vec3(0.299, 0.587, 0.114));
      lum = pow(clamp(lum * 1.45 + 0.05, 0.0, 1.0), 0.82);
      float grain = (hash(pixelCoord + floor(uTime * 12.0)) - 0.5) * 0.09;
      vec2 centered = uv - 0.5;
      float vig = 1.0 - dot(centered, centered) * 0.72;
      vec3 nv = vec3(0.10, 0.95, 0.32) * (lum + grain) * vig;
      nv += vec3(0.02, 0.12, 0.04) * vig;
      color = mix(color, clamp(nv, 0.0, 1.0), uNightVision);
    }

    gl_FragColor = vec4(color, 1.0);
  }
`;

/**
 * Renders a Three.js scene into a low-res color+depth target and a low-res normal target,
 * then composites them with 1px pixel outlines and optional Night-Vision onto the screen.
 */
export class PixelShaderPipeline {
  constructor(renderer, preset = PIXEL_PRESETS[1]) {
    this.renderer = renderer;
    this.preset = preset;
    this.renderWidth = preset.width;
    this.renderHeight = preset.height;

    this.normalMaterial = new THREE.MeshNormalMaterial();
    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this._createTargets(this.renderWidth, this.renderHeight);

    this.postMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.colorTarget.texture },
        tDepth: { value: this.colorTarget.depthTexture },
        tNormal: { value: this.normalTarget.texture },
        uResolution: { value: new THREE.Vector2(this.renderWidth, this.renderHeight) },
        uDepthThreshold: { value: 0.011 },
        uNormalThreshold: { value: 0.52 },
        uOutlineColor: { value: new THREE.Color(0x13101c) },
        uOutlineStrength: { value: 0.92 },
        uNightVision: { value: 0.0 },
        uTime: { value: 0.0 }
      },
      vertexShader: POST_VERTEX,
      fragmentShader: POST_FRAGMENT,
      depthTest: false,
      depthWrite: false
    });

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(quadGeo, this.postMaterial);
    this.postScene.add(this.quad);
  }

  _createTargets(w, h) {
    if (this.colorTarget) this.colorTarget.dispose();
    if (this.normalTarget) this.normalTarget.dispose();

    const depthTexture = new THREE.DepthTexture(w, h);
    depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;

    this.colorTarget = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      depthTexture
    });

    this.normalTarget = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true
    });
  }

  setResolution(w, h) {
    const rw = Math.max(160, Math.round(w));
    const rh = Math.max(90, Math.round(h));
    if (rw === this.renderWidth && rh === this.renderHeight) return;
    this.renderWidth = rw;
    this.renderHeight = rh;
    this._createTargets(rw, rh);
    this.postMaterial.uniforms.tDiffuse.value = this.colorTarget.texture;
    this.postMaterial.uniforms.tDepth.value = this.colorTarget.depthTexture;
    this.postMaterial.uniforms.tNormal.value = this.normalTarget.texture;
    this.postMaterial.uniforms.uResolution.value.set(rw, rh);
  }

  setNightVision(val) {
    this.postMaterial.uniforms.uNightVision.value = val ? 1.0 : 0.0;
  }

  render(scene, camera, elapsedSeconds) {
    const r = this.renderer;
    this.postMaterial.uniforms.uTime.value = elapsedSeconds;

    // 1. Color + Depth pass at low pixel resolution
    r.setRenderTarget(this.colorTarget);
    r.clear();
    r.render(scene, camera);

    // 2. Normal pass at low pixel resolution
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    scene.overrideMaterial = this.normalMaterial;
    scene.background = null;
    r.setRenderTarget(this.normalTarget);
    r.clear();
    r.render(scene, camera);
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;

    // 3. Fullscreen pixel-outline + night-vision composite to screen
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCamera);
  }

  dispose() {
    this.colorTarget?.dispose();
    this.normalTarget?.dispose();
    this.postMaterial?.dispose();
    this.quad?.geometry?.dispose();
  }
}
