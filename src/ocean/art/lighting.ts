import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Scene } from "@babylonjs/core/scene";
import { paintClear, SEA } from "../sea-atmosphere.ts";
import { probe } from "../probe.ts";
import { updateSolidRim } from "./materials.ts";

/**
 * The light rig every object in the sea is lit by, in one place: a warm sun from the front
 * left and a soft sky fill whose underside is the blue bounce of the sea, so the shaded side
 * of a hull or a hill is a cool blue and never black. With the atmosphere-synced rim light
 * and soft cel shading of the solid materials (materials.ts, toon.ts) this is the whole
 * "soft cartoon" lighting; objects never add lights of their own. `LIGHT` is the midday,
 * clear rig; the time of day and the weather (atmosphere.ts) drive the lights, rim tint,
 * fog and clear colour every frame from `SEA`, and a second directional light is the moon.
 */
export const LIGHT = {
  sun: { colour: new Color3(1, 0.93, 0.78), intensity: 1.3 },
  sky: {
    colour: new Color3(0.92, 0.96, 1),
    bounce: new Color3(0.3, 0.5, 0.64),
    intensity: 0.95,
  },
  /** The glow along the edges that face away from the sun (midday baseline; updated dynamically). */
  rim: { colour: new Color3(0.85, 0.95, 1), power: 2.6, strength: 0.25 },
} as const;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Computes the rim-light colour and strength for the current atmosphere:
 * - Midday clear: cool bright sky edge (`~0.25`).
 * - Dawn / sunset (`daylight` ~ 0.15..0.65): warm golden-coral sun rim (`~0.30`).
 * - Night (`daylight` < 0.15): subtle cool moonlight edge (`~0.10`), never midday white.
 * - Overcast / rain (`gloom` -> 1): softened because diffuse cloud light casts weak rims.
 */
export interface RimResult {
  color: [number, number, number];
  strength: number;
}

export function rimColorAt(
  daylight: number,
  sunColour: readonly [number, number, number],
  skyColour: readonly [number, number, number],
  gloom: number,
  out?: RimResult,
): RimResult {
  const d = clamp01(daylight);
  const g = clamp01(gloom);
  // Sunset warmth peaks around twilight (daylight ~ 0.35), fading out at full noon and deep night.
  const sunset = Math.max(0, 1 - Math.abs(d - 0.35) / 0.35);
  const night = 1 - Math.min(1, d / 0.25);

  // Start from cool sky tint, blend warm sun colour during dawn/dusk, then cool moonlight at night.
  let r = mix(skyColour[0] * 0.92, sunColour[0], sunset * 0.78);
  let gr = mix(skyColour[1] * 0.98, sunColour[1], sunset * 0.78);
  let b = mix(skyColour[2], sunColour[2], sunset * 0.78);

  r = mix(r, 0.45, night);
  gr = mix(gr, 0.62, night);
  b = mix(b, 0.92, night);

  const baseStrength = mix(0.24, 0.3, sunset) * (1 - night) + 0.1 * night;
  const strength = baseStrength * (1 - 0.55 * g);
  if (out) {
    out.color[0] = r;
    out.color[1] = gr;
    out.color[2] = b;
    out.strength = strength;
    return out;
  }
  return { color: [r, gr, b], strength };
}

export interface BoatShadowRig {
  /** Registers the player's boat meshes (hull, cabin, rod) as both casters and receivers. */
  setTarget(meshes: AbstractMesh[]): void;
  /** Moves the tight shadow frustum to follow the player's boat each frame. */
  follow(position: Vector3): void;
  dispose(): void;
}

/**
 * Tight 512x512 soft PCF sun shadow map scoped strictly to the player's boat (hull, cabin, rod),
 * automatically paused at night (`SEA.sun.intensity <= 0.08`) and disabled via `?shadows=0`.
 */
export function createBoatShadowRig(
  scene: Scene,
  sun: DirectionalLight,
): BoatShadowRig | undefined {
  if (probe("shadows") === "0") return undefined;
  sun.shadowOrthoScale = 0.08;
  sun.autoCalcShadowZBounds = false;
  sun.shadowMinZ = -26;
  sun.shadowMaxZ = 26;
  sun.orthoLeft = -12;
  sun.orthoRight = 12;
  sun.orthoTop = 12;
  sun.orthoBottom = -12;

  const generator = new ShadowGenerator(512, sun);
  generator.usePercentageCloserFiltering = true;
  generator.filteringQuality = ShadowGenerator.QUALITY_LOW;
  generator.bias = 0.0012;
  generator.normalBias = 0.02;
  generator.darkness = 0.38;

  const focus = new Vector3();
  let activeMeshes: AbstractMesh[] = [];
  let hasTarget = false;

  const observer = scene.onBeforeRenderObservable.add(() => {
    const map = generator.getShadowMap();
    if (!map) return;
    const sunlit = hasTarget && SEA.sun.intensity > 0.08;
    sun.shadowEnabled = sunlit;
    map.refreshRate = sunlit ? 1 : 0;
    if (!sunlit) return;
    sun.position.set(
      focus.x + SEA.sunDirection.x * 20,
      focus.y + SEA.sunDirection.y * 20,
      focus.z + SEA.sunDirection.z * 20,
    );
  });

  return {
    setTarget(meshes: AbstractMesh[]) {
      const map = generator.getShadowMap();
      if (!map) return;
      for (const old of activeMeshes)
        if (!old.isDisposed()) old.receiveShadows = false;
      activeMeshes = meshes.filter((m) => !m.isDisposed());
      map.renderList = activeMeshes;
      for (const mesh of activeMeshes) mesh.receiveShadows = true;
      hasTarget = activeMeshes.length > 0;
    },
    follow(position: Vector3) {
      focus.copyFrom(position);
    },
    dispose() {
      scene.onBeforeRenderObservable.remove(observer);
      for (const old of activeMeshes)
        if (!old.isDisposed()) old.receiveShadows = false;
      activeMeshes = [];
      generator.dispose();
    },
  };
}

export interface ScopedLampRig {
  /** Sets the meshes illuminated by this warm point light (`includedOnlyMeshes`). */
  setTarget(meshes: AbstractMesh[]): void;
  /** Places the light at `at` (world) with effective brightness `level` (0 disables the light). */
  place(at: Vector3, level: number): void;
  dispose(): void;
}

/**
 * Warm scoped point light for a night lantern (player boat mast or nearest fish-market pier).
 * Uses `includedOnlyMeshes` so only the targeted boat/pier shaders read it, and switches off
 * completely during the day (`level <= 0.01`).
 */
export function createScopedLampRig(
  scene: Scene,
  name: string,
  options: { range: number; intensity: number; meshes?: AbstractMesh[] },
): ScopedLampRig {
  const light = new PointLight(name, Vector3.Zero(), scene);
  light.diffuse = new Color3(1, 0.72, 0.36);
  light.specular = new Color3(1, 0.82, 0.5);
  light.range = options.range;
  light.includedOnlyMeshes = options.meshes
    ? options.meshes.filter((m) => !m.isDisposed())
    : [];
  light.setEnabled(false);
  return {
    setTarget(meshes) {
      light.includedOnlyMeshes = meshes.filter((m) => !m.isDisposed());
    },
    place(at, level) {
      const on = level > 0.01 && light.includedOnlyMeshes.length > 0;
      light.setEnabled(on);
      if (!on) return;
      light.position.copyFrom(at);
      light.intensity = options.intensity * level;
    },
    dispose() {
      light.dispose();
    },
  };
}

export function createSeaLights(scene: Scene) {
  const sky = new HemisphericLight("sky-light", new Vector3(0, 1, 0), scene);
  sky.intensity = LIGHT.sky.intensity;
  sky.diffuse = LIGHT.sky.colour.clone();
  sky.groundColor = LIGHT.sky.bounce.clone();
  const sun = new DirectionalLight("sun", SEA.sunDirection.scale(-1), scene);
  sun.intensity = LIGHT.sun.intensity;
  sun.diffuse = LIGHT.sun.colour.clone();
  const moon = new DirectionalLight("moon", SEA.moonDirection.scale(-1), scene);
  moon.intensity = 0;
  moon.diffuse = SEA.moon.colour.clone();
  const shadows = createBoatShadowRig(scene, sun);
  let lastVersion = -1;
  const sunRgb: [number, number, number] = [0, 0, 0];
  const skyRgb: [number, number, number] = [0, 0, 0];
  const rimOut: RimResult = { color: [0, 0, 0], strength: 0 };

  // Once per frame, before drawing: no allocation, the lights, rim tint and fog follow the shared sea.
  scene.onBeforeRenderObservable.add(() => {
    sky.intensity = SEA.sky.intensity;
    sky.diffuse.copyFrom(SEA.sky.colour);
    sky.groundColor.copyFrom(SEA.sky.bounce);
    sun.direction.copyFrom(SEA.sunDirection).scaleInPlace(-1);
    sun.intensity = SEA.sun.intensity;
    sun.diffuse.copyFrom(SEA.sun.colour);
    moon.direction.copyFrom(SEA.moonDirection).scaleInPlace(-1);
    moon.intensity = SEA.moon.intensity;
    moon.diffuse.copyFrom(SEA.moon.colour);
    if (SEA.version !== lastVersion) {
      lastVersion = SEA.version;
      sunRgb[0] = SEA.sun.colour.r;
      sunRgb[1] = SEA.sun.colour.g;
      sunRgb[2] = SEA.sun.colour.b;
      skyRgb[0] = SEA.sky.colour.r;
      skyRgb[1] = SEA.sky.colour.g;
      skyRgb[2] = SEA.sky.colour.b;
      rimColorAt(SEA.grade.y, sunRgb, skyRgb, SEA.weather.y, rimOut);
      updateSolidRim(
        scene,
        rimOut.color[0],
        rimOut.color[1],
        rimOut.color[2],
        rimOut.strength,
      );
    }
    if (scene.fogMode === Scene.FOGMODE_EXP2) {
      scene.fogDensity = SEA.fogDensity;
      scene.fogColor.copyFrom(SEA.horizon);
    }
    paintClear(scene.clearColor);
  });
  return { sky, sun, moon, shadows };
}
