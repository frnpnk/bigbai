// Push skin that lies underneath the active outfit slightly back in depth,
// keeping garment silhouettes intact while hiding skin poke-through.
import * as THREE from 'three';

const COVERAGE_SLOTS = {
  underwear: ['outfit_underwear_top', 'outfit_underwear_bottom'],
  swimwear: ['outfit_swimwear', null],
  gym: ['outfit_gym_top', 'outfit_gym_bottom'],
  pyjamas: ['outfit_pyjamas_top', 'outfit_pyjamas_bottom']
};
const CHANNELS = ['underwear', 'swimwear', 'gym', 'pyjamas'];

function baseName(obj) {
  return (obj.name || '').replace(/_\d+$/, '');
}

function skinMesh(obj) {
  for (let o = obj; o; o = o.parent) {
    const n = baseName(o);
    if (n === 'body' || n === 'body_fill') return true;
    if (n.startsWith('outfit_') || n === 'hair' || n === 'shoes') return false;
  }
  return false;
}

export function attachCoverageShader(material, previous = null) {
  const u = material._outfitCoverage;
  if (!u) return;
  const ps1 = previous || material.userData?.isPs1Material;
  const snap = material.onBeforeCompile;
  material.customProgramCacheKey = () => ps1 ? 'ps1_outfit_coverage_v1' : 'outfit_coverage_v1';
  material.onBeforeCompile = (shader, renderer) => {
    if (ps1) snap.call(material, shader, renderer);
    shader.uniforms.uCoverChannel = u.channel;
    shader.uniforms.uCoverEnabled = u.enabled;
    shader.vertexShader = 'attribute vec4 _cover_top;\nattribute vec4 _cover_bottom;\nuniform vec4 uCoverChannel;\nvarying vec2 vOutfitCover;\nvarying float vCoverDepthDelta;\n' +
      shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vOutfitCover = vec2(dot(_cover_top, uCoverChannel), dot(_cover_bottom, uCoverChannel)) * 2.0 - 1.0;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n vec4 coverOriginal = projectionMatrix * mvPosition;\n vec4 coverBiased = projectionMatrix * vec4(mvPosition.xyz - vec3(0.0, 0.0, 0.04), 1.0);\n vCoverDepthDelta = 0.5 * (coverBiased.z / coverBiased.w - coverOriginal.z / coverOriginal.w);');
    shader.fragmentShader = 'uniform vec2 uCoverEnabled;\nvarying vec2 vOutfitCover;\nvarying float vCoverDepthDelta;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' +
        'gl_FragDepth = gl_FragCoord.z;\n' +
        'if ((uCoverEnabled.y > 0.5 && vOutfitCover.y > -0.15) || (uCoverEnabled.x > 0.5 && vOutfitCover.x > -0.15)) gl_FragDepth = clamp(gl_FragCoord.z + vCoverDepthDelta, 0.0, 1.0);');
  };
  material.needsUpdate = true;
}

export function copyCoverageShader(original, target) {
  if (!original?._outfitCoverage) return target;
  target._outfitCoverage = original._outfitCoverage;
  attachCoverageShader(target);
  return target;
}

export function prepareOutfitCoverage(model) {
  model.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry?.attributes?._cover_top || !obj.geometry?.attributes?._cover_bottom) return;
    if (!skinMesh(obj)) return;
    const u = {
      channel: { value: new THREE.Vector4(0, 0, 0, 0) },
      enabled: { value: new THREE.Vector2(0, 0) }
    };
    const prepare = (m) => {
      const c = m.clone();
      c._outfitCoverage = u;
      // Restore PS1 snapping, which Material.clone() does not copy.
      if (m.userData?.isPs1Material) {
        c.onBeforeCompile = m.onBeforeCompile;
      }
      attachCoverageShader(c);
      return c;
    };
    obj.material = Array.isArray(obj.material) ? obj.material.map(prepare) : prepare(obj.material);
    obj.userData.outfitCoverage = true;
    coverageByMesh.set(obj, u);
  });
}

const coverageByMesh = new WeakMap();

export function updateOutfitCoverage(model, outfit) {
  const garments = new Map();
  model.traverse((obj) => {
    if (!obj.isMesh) return;
    let n = baseName(obj);
    if (!n.startsWith('outfit_') && obj.parent) n = baseName(obj.parent);
    if (n.startsWith('outfit_') && !garments.has(n)) garments.set(n, obj);
  });
  model.traverse((obj) => {
    const u = coverageByMesh.get(obj);
    if (!u) return;
    const ch = CHANNELS.indexOf(outfit);
    u.enabled.value.set(0, 0);
    u.channel.value.set(0, 0, 0, 0);
    if (ch < 0) return;
    u.channel.value.setComponent(ch, 1);
    COVERAGE_SLOTS[outfit].forEach((name, i) => {
      const g = name && garments.get(name);
      if (!g) return;
      const m = Array.isArray(g.material) ? g.material[0] : g.material;
      if (!m?.color) return;
      u.enabled.value.setComponent(i, 1);
    });
  });
}
