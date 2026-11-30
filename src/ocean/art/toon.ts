import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";

/**
 * Soft cel shading for the solid materials: the final colour is pulled toward soft,
 * smoothstepped brightness bands (never a harsh `floor()` cliff) with a subtle cool-shadow /
 * warm-highlight tint so hulls, hills and fish read with rich coastal volume instead of muddy
 * grey shadows. One plugin, added by `solidMaterial`, so every solid object gets the same look.
 */
export const TOON = {
  /** Brightness bands. */
  steps: 5,
  /** Smoothstep transition zone inside each band (0..1); wider = creamier edges. */
  edgeLow: 0.18,
  edgeHigh: 0.82,
} as const;

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Pure CPU mirror of the fragment shader's soft cel ramp (for unit tests). */
export function softToonStep(lum: number, steps: number = TOON.steps): number {
  const scaled = Math.max(0, lum) * steps;
  const band = Math.floor(scaled);
  const frac = scaled - band;
  return (band + smoothstep(TOON.edgeLow, TOON.edgeHigh, frac)) / steps;
}

// The base class asks for the shader code while it is being built, before any field of this
// class exists, so the amount waits here keyed by the material.
const amounts = new WeakMap<object, number>();

class ToonPlugin extends MaterialPluginBase {
  constructor(material: StandardMaterial) {
    super(material, "Toon", 200, { TOON: false });
    this._enable(true);
  }
  override getClassName() {
    return "ToonPlugin";
  }
  override prepareDefines(defines: Record<string, unknown>) {
    defines.TOON = true;
  }
  override getCustomCode(shaderType: string) {
    if (shaderType !== "fragment") return null;
    const amount = (amounts.get(this._material) ?? 0).toFixed(2);
    return {
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
#ifdef TOON
        {
          float lum = max(dot(color.rgb, vec3(0.299, 0.587, 0.114)), 0.0001);
          float scaled = lum * ${TOON.steps.toFixed(1)};
          float band = floor(scaled);
          float soft = (band + smoothstep(${TOON.edgeLow.toFixed(2)}, ${TOON.edgeHigh.toFixed(2)}, fract(scaled))) / ${TOON.steps.toFixed(1)};
          color.rgb *= mix(1.0, max(soft, 0.08) / lum, ${amount});
          // Subtle coastal colour shift: shadows lean cool sea-blue, sunlit areas stay warm.
          float lit = smoothstep(0.18, 0.72, lum);
          vec3 tint = mix(vec3(0.88, 0.94, 1.08), vec3(1.03, 1.01, 0.97), lit);
          color.rgb *= mix(vec3(1.0), tint, ${(Number(amount) * 0.65).toFixed(2)});
        }
#endif`,
    };
  }
}

/** Adds the soft cel shading to a solid material; `amount` 0 leaves it smooth. */
export function addToon(material: StandardMaterial, amount: number) {
  if (amount <= 0) return undefined;
  amounts.set(material, amount);
  return new ToonPlugin(material);
}
