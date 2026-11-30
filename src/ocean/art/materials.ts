import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { FresnelParameters } from "@babylonjs/core/Materials/fresnelParameters";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { LIGHT } from "./lighting.ts";
import { addToon } from "./toon.ts";

/**
 * The only two kinds of material the sea game's objects use, so every object is lit the same
 * way and a change to the look is made here:
 *
 * - a SOLID material: vertex colours lit by the scene's lights, with one of a few "looks"
 *   (how shiny, whether it glows a little). One material per look and scene, shared by every
 *   mesh that asks for it, so a scene has a handful of them, not one per object.
 * - a GLOW material: unlit, flat colour (and an optional texture) for things that must stay
 *   readable whatever the light: the fishing line, the lure, rings, foam.
 *
 * The water, sky and wake are shaders of their own (water.ts, sky.ts, wake-mesh.ts).
 */
export type SolidLook = "matte" | "satin" | "gloss" | "buoy" | "gull";

interface Look {
  /** Grey level of the shine (0 is none). */
  shine: number;
  /** A little light the object gives off so it stays readable in shade. */
  glow: readonly [number, number, number];
  /** False draws only the outside of each face (closed shapes). */
  doubleSided: boolean;
  /** How much of the rim light it takes (0 none, 1 full). */
  rim: number;
  /** How much the cel shading flattens the brightness (0 smooth, 1 flat steps). */
  toon: number;
}

const LOOKS: Record<SolidLook, Look> = {
  /** Terrain and rock: no shine. */
  matte: { shine: 0, glow: [0, 0, 0], doubleSided: true, rim: 0.5, toon: 0 },
  /** Boats and creatures: a faint highlight. */
  satin: { shine: 0.12, glow: [0, 0, 0], doubleSided: true, rim: 1, toon: 0.7 },
  /** The rod: a clear highlight. */
  gloss: { shine: 0.3, glow: [0, 0, 0], doubleSided: true, rim: 1, toon: 0.7 },
  /** Buoys: closed shapes with a warm glow. */
  buoy: {
    shine: 0,
    glow: [0.18, 0.16, 0.14],
    doubleSided: false,
    rim: 1,
    toon: 0.7,
  },
  /** Gulls: bright from every side. */
  gull: {
    shine: 0,
    glow: [0.35, 0.35, 0.35],
    doubleSided: true,
    rim: 0,
    toon: 0,
  },
};

const solids = new WeakMap<Scene, Map<SolidLook, StandardMaterial>>();
const rimState = new WeakMap<
  Scene,
  { r: number; g: number; b: number; strength: number }
>();

/** The shared solid material for a look in this scene. */
export function solidMaterial(scene: Scene, look: SolidLook): StandardMaterial {
  let byLook = solids.get(scene);
  if (!byLook) solids.set(scene, (byLook = new Map()));
  let found = byLook.get(look);
  if (!found) {
    const spec = LOOKS[look];
    found = new StandardMaterial(`solid-${look}`, scene);
    found.diffuseColor = Color3.White();
    found.specularColor = new Color3(spec.shine, spec.shine, spec.shine);
    found.backFaceCulling = !spec.doubleSided;
    // The rim light: a soft edge on faces turning away from the viewer, using the latest
    // atmosphere rim for this scene (falling back to the midday baseline before the first tick).
    const glow = new Color3(...spec.glow);
    const active = rimState.get(scene);
    const k = (active ? active.strength : LIGHT.rim.strength) * spec.rim;
    const rim = active
      ? new Color3(active.r * k, active.g * k, active.b * k)
      : LIGHT.rim.colour.scale(k);
    found.emissiveColor = Color3.White();
    found.emissiveFresnelParameters = new FresnelParameters({
      power: LIGHT.rim.power,
      bias: 0,
      leftColor: glow,
      rightColor: glow.add(rim),
    });
    addToon(found, spec.toon);
    byLook.set(look, found);
  }
  return found;
}

/**
 * Updates the dynamic rim-light tint on every shared solid material in `scene` without allocating.
 * Called from `art/lighting.ts` as the sky and sun move from midday to sunset and night.
 */
export function updateSolidRim(
  scene: Scene,
  r: number,
  g: number,
  b: number,
  strength: number,
) {
  let cached = rimState.get(scene);
  if (!cached) {
    cached = { r, g, b, strength };
    rimState.set(scene, cached);
  } else {
    cached.r = r;
    cached.g = g;
    cached.b = b;
    cached.strength = strength;
  }
  const byLook = solids.get(scene);
  if (!byLook) return;
  for (const [look, mat] of byLook) {
    const spec = LOOKS[look];
    const params = mat.emissiveFresnelParameters;
    if (!params) continue;
    const k = strength * spec.rim;
    params.rightColor.set(
      spec.glow[0] + r * k,
      spec.glow[1] + g * k,
      spec.glow[2] + b * k,
    );
  }
}

/** Gives a mesh a solid look and tells it to read its colours from its vertices. */
export function useSolid(mesh: Mesh, look: SolidLook): Mesh {
  mesh.material = solidMaterial(mesh.getScene(), look);
  mesh.useVertexColors = true;
  return mesh;
}

export interface GlowOptions {
  color?: Color3;
  texture?: Texture;
  /** Alpha comes from the texture. */
  textureAlpha?: boolean;
  alpha?: number;
  /** Default true. */
  doubleSided?: boolean;
}

/** An unlit material of its own (each glowing thing fades and recolours on its own). */
export function glowMaterial(
  scene: Scene,
  name: string,
  options: GlowOptions = {},
): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.disableLighting = true;
  material.emissiveColor = options.color ?? Color3.White();
  material.backFaceCulling = !(options.doubleSided ?? true);
  if (options.texture) {
    material.diffuseTexture = options.texture;
    material.useAlphaFromDiffuseTexture = options.textureAlpha ?? true;
  }
  if (options.alpha !== undefined) material.alpha = options.alpha;
  return material;
}
