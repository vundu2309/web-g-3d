import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Effect } from "@babylonjs/core/Materials/effect";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { beaconLevel } from "./atmosphere.ts";
import { SEA } from "./sea-atmosphere.ts";

/**
 * The lighthouse lamp at night: a soft halo that always faces the camera and two long beams that
 * sweep round the sea, drawn additively (so they add light and never hide anything), two meshes
 * and two draw calls, switched off by day. Its level comes from the shared atmosphere
 * (`beaconLevel`: dusk to dawn, dimmer in rain and mist). Purely a look.
 */
const BEAM_LENGTH = 300;
const SWEEP = 0.7; // rad/s

Effect.ShadersStore["beaconHaloVertexShader"] = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
Effect.ShadersStore["beaconHaloFragmentShader"] = `
precision highp float;
varying vec2 vUv;
uniform vec3 color;
uniform float level;
void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r = length(d);
  float edge = 1.0 - smoothstep(0.68, 1.0, r);
  float core = exp(-r * r * 52.0);
  float mid = exp(-r * r * 11.0);
  float outer = exp(-r * r * 3.6);
  float glint = (exp(-abs(d.y) * 18.0 - abs(d.x) * 3.4) + exp(-abs(d.x) * 18.0 - abs(d.y) * 3.4)) * 0.14 * (1.0 - smoothstep(0.55, 0.95, r));
  vec3 hot = mix(color, vec3(1.0, 0.98, 0.92), 0.72);
  vec3 outerCol = mix(color, color * color, 0.55);
  vec3 rgb = (hot * (core * 0.95 + glint) + color * (mid * 0.52) + outerCol * (outer * 0.28)) * edge * level;
  float a = clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0);
  gl_FragColor = vec4(rgb, a);
}`;
Effect.ShadersStore["beaconBeamVertexShader"] =
  Effect.ShadersStore["beaconHaloVertexShader"]!;
Effect.ShadersStore["beaconBeamFragmentShader"] = `
precision highp float;
varying vec2 vUv;
uniform vec3 color;
uniform float level;
void main() {
  float along = clamp(vUv.x, 0.0, 1.0);
  float across = abs(vUv.y - 0.5) * 2.0;
  float core = pow(max(1.0 - across * across, 0.0), 1.8);
  float a = pow(1.0 - along, 1.7) * core * smoothstep(0.0, 0.03, along) * 0.28 * level;
  vec3 tint = mix(color, vec3(1.0, 0.97, 0.9), (1.0 - across) * 0.35 * (1.0 - along));
  gl_FragColor = vec4(tint * a, a);
}`;
Effect.ShadersStore["beaconSweepVertexShader"] = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 worldViewProjection;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vWorld = (world * vec4(position, 1.0)).xyz;
  vNormal = normalize(mat3(world) * normal);
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
Effect.ShadersStore["beaconSweepFragmentShader"] = `
precision highp float;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormal;
uniform vec3 cameraPosition;
uniform vec3 color;
uniform float level;
void main() {
  float along = clamp(vUv.x, 0.0, 1.0);
  float across = abs(vUv.y - 0.5) * 2.0;
  float core = pow(max(1.0 - across * across, 0.0), 1.8);
  vec3 viewDir = normalize(cameraPosition - vWorld);
  float facing = smoothstep(0.06, 0.42, abs(dot(normalize(vNormal), viewDir)));
  float a = pow(1.0 - along, 1.7) * core * smoothstep(0.0, 0.03, along) * facing * 0.28 * level;
  vec3 tint = mix(color, vec3(1.0, 0.97, 0.9), (1.0 - across) * 0.35 * (1.0 - along));
  gl_FragColor = vec4(tint * a, a);
}`;

const COLOR = new Color3(1, 0.84, 0.46);

/** Subtle organic flame flicker around 1.0 (stays within 0.91..1.09). */
export function lampWaver(time: number, phase = 0): number {
  return (
    1 +
    0.035 * Math.sin(time * 5.3 + 1.1 + phase) +
    0.025 * Math.sin(time * 9.7 + phase * 1.7) +
    0.025 * Math.sin(time * 2.1 + 0.4 + phase * 0.6)
  );
}

export function lightMaterial(
  name: string,
  scene: Scene,
  shader: string,
  color: Color3 = COLOR,
) {
  const sweep = shader === "beaconSweep";
  const m = new ShaderMaterial(
    name,
    scene,
    { vertex: shader, fragment: shader },
    {
      attributes: sweep ? ["position", "normal", "uv"] : ["position", "uv"],
      uniforms: sweep
        ? ["world", "worldViewProjection", "cameraPosition", "color", "level"]
        : ["worldViewProjection", "color", "level"],
      needAlphaBlending: true,
    },
  );
  m.backFaceCulling = false;
  m.disableDepthWrite = true;
  m.alphaMode = Constants.ALPHA_ONEONE;
  m.setColor3("color", color);
  m.setFloat("level", 0);
  return m;
}

/** Two beams (one each way) as a vertical and a horizontal strip, with normals for view-angle fade. */
export function beamGeometry(length = BEAM_LENGTH) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const strip = (dir: number, vertical: boolean) => {
    const base = positions.length / 3;
    const nx = 0;
    const ny = vertical ? 0 : 1;
    const nz = vertical ? 1 : 0;
    for (const t of [0, 1]) {
      const x = dir * (0.8 + t * length);
      const w = 1.2 + t * 14;
      for (const side of [-1, 1]) {
        positions.push(x, vertical ? side * w : 0, vertical ? 0 : side * w);
        normals.push(nx, ny, nz);
        uvs.push(t, side * 0.5 + 0.5);
      }
    }
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };
  for (const dir of [1, -1]) {
    strip(dir, true);
    strip(dir, false);
  }
  return { positions, normals, uvs, indices };
}

export interface Beacon {
  update(time: number): void;
}

/** A lamp at a world position. */
export function createBeacon(
  scene: Scene,
  at: { x: number; y: number; z: number },
  name = "beacon",
): Beacon {
  const haloMaterial = lightMaterial(`${name}-halo`, scene, "beaconHalo");
  const halo = new Mesh(`${name}-halo`, scene);
  const size = 22;
  const quad = new VertexData();
  quad.positions = [
    -size / 2,
    -size / 2,
    0,
    size / 2,
    -size / 2,
    0,
    -size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    0,
  ];
  quad.uvs = [0, 0, 1, 0, 0, 1, 1, 1];
  quad.indices = [0, 1, 2, 1, 3, 2];
  quad.applyToMesh(halo);
  halo.billboardMode = Mesh.BILLBOARDMODE_ALL;
  halo.material = haloMaterial;

  const beamMaterial = lightMaterial(`${name}-beam`, scene, "beaconSweep");
  const beam = new Mesh(`${name}-beam`, scene);
  const geometry = beamGeometry();
  const data = new VertexData();
  data.positions = geometry.positions;
  data.normals = geometry.normals;
  data.uvs = geometry.uvs;
  data.indices = geometry.indices;
  data.applyToMesh(beam);
  beam.material = beamMaterial;

  for (const mesh of [halo, beam]) {
    mesh.position.set(at.x, at.y, at.z);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isVisible = false;
  }
  return {
    update(time, amount = 1) {
      const level =
        beaconLevel(SEA.grade.y, SEA.weather.y, SEA.weather.z) * amount;
      const on = level > 0.01;
      halo.isVisible = on;
      beam.isVisible = on;
      if (!on) return;
      haloMaterial.setFloat("level", level);
      beamMaterial.setFloat("level", level);
      if (scene.activeCamera)
        beamMaterial.setVector3("cameraPosition", scene.activeCamera.position);
      beam.rotation.y = time * SWEEP;
    },
  };
}

/**
 * A camera-facing warm halo for a lantern (on a boat or a fixed pier post). Water reflections are
 * computed directly in `water.ts` so they break up across the real waves instead of floating as a
 * rigid flat disk.
 */
export interface LampHalo {
  /** Updates halo position & brightness; returns effective level (0..1). */
  update(time: number, amount?: number, worldPos?: Vector3): number;
  /** Updates the local offset when a boat changes tier. */
  setOffset(at: { x: number; y: number; z: number }): void;
  hide(): void;
  dispose(): void;
}

export function createLampHalo(
  scene: Scene,
  parent: TransformNode | null,
  options: {
    at: { x: number; y: number; z: number };
    haloSize: number;
    gain?: number;
    phase?: number;
    color?: Color3;
  },
  name = "lamp-halo",
): LampHalo {
  const quad = new VertexData();
  const h = options.haloSize / 2;
  quad.positions = [-h, -h, 0, h, -h, 0, -h, h, 0, h, h, 0];
  quad.uvs = [0, 0, 1, 0, 0, 1, 1, 1];
  quad.indices = [0, 1, 2, 1, 3, 2];
  const mat = lightMaterial(name, scene, "beaconHalo", options.color ?? COLOR);
  const mesh = new Mesh(name, scene);
  quad.applyToMesh(mesh);
  mesh.material = mat;
  mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isVisible = false;
  const lamp = new Vector3(options.at.x, options.at.y, options.at.z);
  const gain = options.gain ?? 0.85;
  const phase = options.phase ?? 0;
  if (!parent) mesh.position.copyFrom(lamp);
  return {
    setOffset(at) {
      lamp.set(at.x, at.y, at.z);
      if (!parent) mesh.position.copyFrom(lamp);
    },
    update(time, amount = 1, worldPos) {
      const level =
        beaconLevel(SEA.grade.y, SEA.weather.y, SEA.weather.z) * amount;
      const on = level > 0.01;
      mesh.isVisible = on;
      if (!on) return 0;
      if (parent) {
        parent.computeWorldMatrix(true);
        Vector3.TransformCoordinatesToRef(
          lamp,
          parent.getWorldMatrix(),
          mesh.position,
        );
        mesh.scaling.setAll(parent.absoluteScaling.x);
      }
      if (worldPos) worldPos.copyFrom(mesh.position);
      const waver = lampWaver(time, phase);
      mat.setFloat("level", gain * level * waver);
      return Math.max(level * waver, 0);
    },
    hide() {
      mesh.isVisible = false;
    },
    dispose() {
      mesh.dispose();
      mat.dispose();
    },
  };
}

/**
 * A lamp's light for a small boat's lantern: a warm temperature-graded halo round the lamp.
 * Water reflections are drawn in the sea shader (`water.ts`) so they bend and sparkle on the waves.
 */
export interface LampLight {
  /** `amount` (0..1) thins the glow out (a boat that is fading away). */
  update(time: number, amount?: number): number;
  /** Hides the halo (the boat is switched off and no longer updates it). */
  hide(): void;
  dispose(): void;
}

export function createLampLight(
  scene: Scene,
  parent: TransformNode,
  options: {
    at: { x: number; y: number; z: number };
    haloSize: number;
    poolSize: number;
    /** Local height of the water's surface under the lamp (kept for signature compatibility). */
    water: number;
  },
  name = "lamp-light",
): LampLight {
  const halo = createLampHalo(
    scene,
    parent,
    { at: options.at, haloSize: options.haloSize, gain: 0.8 },
    `${name}-halo`,
  );
  return {
    update(time, amount = 1) {
      return halo.update(time, amount);
    },
    hide() {
      halo.hide();
    },
    dispose() {
      halo.dispose();
    },
  };
}
