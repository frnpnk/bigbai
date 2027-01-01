import * as THREE from 'three';
import { copyCoverageShader } from './OutfitCoverage.js';
import { attachPs1VertexSnap } from './CharacterManager3D.js';

/**
 * Cache smooth counterparts of the toon materials and swap between them.
 * The original material objects are restored unchanged when the shader is enabled.
 */
export class ShaderMaterialSwitcher {
  constructor() {
    this.toSmooth = new Map();
    this.toOriginal = new Map();
  }

  _createSmooth(original) {
    if (original.isMeshToonMaterial) {
      // PS1 style uses flat-shaded Lambert + NearestFilter texture + subtle vertex snap
      if (original.userData?.isPs1Material) {
        const ps1Smooth = new THREE.MeshLambertMaterial({
          name: original.name,
          color: original.color.clone(),
          map: original.map,
          emissive: original.emissive.clone(),
          emissiveIntensity: original.emissiveIntensity,
          vertexColors: original.vertexColors,
          transparent: original.transparent,
          opacity: original.opacity,
          alphaTest: original.alphaTest,
          side: original.side,
          depthTest: original.depthTest,
          depthWrite: original.depthWrite,
          blending: original.blending,
          fog: original.fog,
          visible: original.visible,
          flatShading: true
        });
        ps1Smooth.userData.isPs1Material = true;
        attachPs1VertexSnap(ps1Smooth);
        return ps1Smooth;
      }

      const smooth = new THREE.MeshStandardMaterial({
        name: original.name,
        color: original.color.clone(),
        map: original.map,
        alphaMap: original.alphaMap,
        aoMap: original.aoMap,
        aoMapIntensity: original.aoMapIntensity,
        lightMap: original.lightMap,
        lightMapIntensity: original.lightMapIntensity,
        emissive: original.emissive.clone(),
        emissiveIntensity: original.emissiveIntensity,
        emissiveMap: original.emissiveMap,
        bumpMap: original.bumpMap,
        bumpScale: original.bumpScale,
        normalMap: original.normalMap,
        normalScale: original.normalScale.clone(),
        displacementMap: original.displacementMap,
        displacementScale: original.displacementScale,
        displacementBias: original.displacementBias,
        roughness: (original.name || '').toLowerCase().includes('eye')
          ? 0.18
          : (original.name || '').toLowerCase().includes('skin')
            ? 0.65
            : (original.name || '').toLowerCase().includes('lip')
              ? 0.48
              : (original.name || '').toLowerCase().includes('shoe')
                ? 0.58
                : 0.82,
        metalness: 0,
        vertexColors: original.vertexColors,
        transparent: original.transparent,
        opacity: original.opacity,
        alphaTest: original.alphaTest,
        side: original.side,
        depthTest: original.depthTest,
        depthWrite: original.depthWrite,
        blending: original.blending,
        fog: original.fog,
        visible: original.visible,
        flatShading: false
      });
      return smooth;
    }

    // The pool uses a custom shader. Convert its colors for direct screen rendering.
    const smooth = original.clone();
    smooth.uniforms = original.uniforms;
    smooth.fragmentShader = original.fragmentShader
      .replace('vec3 col = wave > 0.55 ? uHighlight : (wave > -0.1 ? uColorA : uColorB);',
        'vec3 col = mix(uColorB, uColorA, 0.5 + 0.5 * wave);\n          col = mix(col, uHighlight, smoothstep(0.4, 0.9, wave) * 0.65);')
      .replace('gl_FragColor = vec4(col, 1.0);',
        'gl_FragColor = vec4(col, 1.0);\n          #include <colorspace_fragment>');
    return smooth;
  }

  forgetSubtree(root) {
    if (!root) return;
    root.traverse((obj) => {
      if (!obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        const orig = this.toOriginal.get(m) || m;
        const smooth = this.toSmooth.get(orig);
        if (smooth) {
          smooth.dispose();
          this.toSmooth.delete(orig);
          this.toOriginal.delete(smooth);
        }
      }
    });
  }

  apply(scene, shaderEnabled) {
    const swap = (current) => {
      const original = this.toOriginal.get(current) || current;
      if (shaderEnabled) {
        const smooth = this.toSmooth.get(original);
        if (smooth && current === smooth) {
          this._sync(smooth, original);
        }
        return original;
      }

      if (!original.isMeshToonMaterial && !(original.isShaderMaterial && original.userData.poolWater)) {
        return current;
      }
      let smooth = this.toSmooth.get(original);
      if (!smooth) {
        smooth = copyCoverageShader(original, this._createSmooth(original));
        this.toSmooth.set(original, smooth);
        this.toOriginal.set(smooth, original);
      } else if (current === original) {
        this._sync(original, smooth);
      }
      return smooth;
    };

    scene.traverse((obj) => {
      if (!obj.material) return;
      if (Array.isArray(obj.material)) {
        for (let i = 0; i < obj.material.length; i++) obj.material[i] = swap(obj.material[i]);
      } else {
        obj.material = swap(obj.material);
      }
    });
  }

  _sync(from, to) {
    if (
      (!from.isMeshToonMaterial && !from.isMeshStandardMaterial && !from.isMeshLambertMaterial) ||
      (!to.isMeshToonMaterial && !to.isMeshStandardMaterial && !to.isMeshLambertMaterial)
    ) return;
    to.color.copy(from.color);
    to.emissive.copy(from.emissive);
    to.emissiveIntensity = from.emissiveIntensity;
    to.opacity = from.opacity;
  }

  dispose() {
    for (const smooth of this.toSmooth.values()) smooth.dispose();
    this.toSmooth.clear();
    this.toOriginal.clear();
  }
}
