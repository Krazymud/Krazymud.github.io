import {
  AdditiveBlending, Color, DynamicDrawUsage, FrontSide, Group, InstancedBufferAttribute, InstancedMesh,
  Mesh, Object3D, PlaneGeometry, ShaderMaterial, Vector2, type Scene,
} from 'three'
import type { Action } from './moves'
import type { Detail } from './preferences'
import { clamp, ease, rest, type Pose } from './space'

export type MeldKind = '碰' | '明杠' | '暗杠' | '补杠'
export interface MeldLight {
  show(action: Action | null, elapsed: number): void
  dispose(): void
}

interface Profile {
  mode: number
  duration: number
  padX: number
  padY: number
  intensity: number
  core: Color
  edge: Color
  sparksHd: number
  sparksUltra: number
  sparkCore: Color
  sparkEdge: Color
  sparkPeak: number
}

interface Target {
  kind: MeldKind
  cx: number
  cy: number
  baseZ: number
  tileTopZ: number
  yaw: number
  width: number
  depth: number
  size: number
  seed: number
}

interface SparkSpec {
  u: number
  v: number
  nx: number
  ny: number
  tx: number
  ty: number
  birth: number
  life: number
  reach: number
  drift: number
  z0: number
  z1: number
  len: number
  thick: number
  mix: number
  weight: number
}

// All post-impact meld feedback settles strictly within 365 ms so it stays
// crisp, syncs with the table clack, and never lingers into the next turn.
export const MELD_MAX_MS = 365

const profiles: Record<MeldKind, Profile> = {
  碰: {
    mode: 0,
    duration: 240,
    padX: 0.56,
    padY: 0.56,
    intensity: 0.86,
    core: new Color('#fff7e2'),
    edge: new Color('#e5c172'),
    sparksHd: 0,
    sparksUltra: 0,
    sparkCore: new Color('#fff7e2'),
    sparkEdge: new Color('#e5c172'),
    sparkPeak: 0,
  },
  明杠: {
    mode: 1,
    duration: 360,
    padX: 0.96,
    padY: 0.92,
    intensity: 1.12,
    core: new Color('#fff2c4'),
    edge: new Color('#dc962d'),
    sparksHd: 10,
    sparksUltra: 18,
    sparkCore: new Color('#fff6d4'),
    sparkEdge: new Color('#eda83a'),
    sparkPeak: 1.22,
  },
  暗杠: {
    mode: 2,
    duration: 345,
    padX: 0.88,
    padY: 0.84,
    intensity: 1.24,
    core: new Color('#ffe0a7'),
    edge: new Color('#ce6823'),
    sparksHd: 4,
    sparksUltra: 8,
    sparkCore: new Color('#f2c77c'),
    sparkEdge: new Color('#a86824'),
    sparkPeak: 0.98,
  },
  补杠: {
    mode: 3,
    duration: 295,
    padX: 0.34,
    padY: 0.54,
    intensity: 1.05,
    core: new Color('#fffbde'),
    edge: new Color('#64eab7'),
    sparksHd: 4,
    sparksUltra: 8,
    sparkCore: new Color('#f3fff0'),
    sparkEdge: new Color('#73ffd0'),
    sparkPeak: 1.1,
  },
}

const TILE_HALF_W = 0.5
const TILE_HALF_D = 0.67
const TILE_THICK = 0.68
// Clears porcelain contact shadows (z = 0.035) while remaining far beneath
// resting tile top surfaces (0.68 * size) so opaque tiles always occlude it.
const SURFACE_LIFT = 0.048

const rimVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const rimFragment = /* glsl */ `
uniform vec2 uPlaneSize;
uniform vec2 uHalfBox;
uniform float uProgress;
uniform float uMode;
uniform float uIntensity;
uniform vec3 uCoreColor;
uniform vec3 uEdgeColor;
varying vec2 vUv;

float gauss(float x, float width) {
  float k = x / width;
  return exp(-k * k);
}

void main() {
  vec2 p = (vUv - 0.5) * uPlaneSize;
  float r = 0.092;
  vec2 q = abs(p) - (uHalfBox - vec2(r));
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;

  // Strict interior mask keeps tile faces and concealed backs untouched even
  // before depth testing against the opaque tile bodies.
  float outside = smoothstep(-0.015, 0.015, d);
  vec2 edgeDist = 0.5 * uPlaneSize - abs(p);
  float planeMask = smoothstep(0.0, 0.14, min(edgeDist.x, edgeDist.y));
  float u = clamp(uProgress, 0.0, 1.0);
  float invU = max(1.0 - u, 0.0001);

  float alpha = 0.0;
  float coreMix = 0.0;

  if (uMode < 0.5) {
    // 碰: compact, crisp porcelain-ivory rim snap.
    float ringPos = 0.02 + 0.26 * (1.0 - pow(invU, 2.6));
    float ring = gauss(d - ringPos, mix(0.036, 0.068, u));
    float seam = exp(-max(d, 0.0) * 10.5) * (1.0 - u * 0.72);
    float corner = smoothstep(0.45, 1.0, abs(p.x) / max(uHalfBox.x, 0.001))
                 * smoothstep(0.45, 1.0, abs(p.y) / max(uHalfBox.y, 0.001));
    alpha = ring * 0.62 + seam * (0.34 + 0.18 * corner);
    coreMix = clamp(ring * 0.78 + seam * 0.55, 0.0, 1.0);
  } else if (uMode < 1.5) {
    // 明杠: dual golden perimeter streams + warm expanding ground sheen.
    vec2 np = p / max(uHalfBox, vec2(0.001));
    float ang = atan(np.y, np.x);
    float flowWave = max(0.5 + 0.5 * cos(2.0 * (ang - u * 4.4)), 0.0001);
    float stream = pow(flowWave, 3.2);
    float glint = pow(flowWave, 9.0);
    float contour = gauss(d - 0.045, 0.055);
    float wavePos = 0.03 + 0.53 * (1.0 - pow(invU, 2.4));
    float wave = gauss(d - wavePos, mix(0.05, 0.14, u)) * (1.0 - u * 0.55);
    float glow = exp(-max(d, 0.0) * 4.2) * (0.26 + 0.30 * stream);
    alpha = contour * (0.46 + 0.58 * stream + 0.42 * glint) + wave * (0.42 + 0.24 * stream) + glow;
    coreMix = clamp(contour * (0.52 + 0.48 * stream) + glint * 0.65, 0.0, 1.0);
  } else if (uMode < 2.5) {
    // 暗杠: grounded, weightier antique bronze double-band seal.
    vec2 np = p / max(uHalfBox, vec2(0.001));
    float poise = 0.84 + 0.16 * cos(2.0 * atan(np.y, np.x));
    float band1Pos = 0.04 + 0.38 * (1.0 - pow(invU, 1.85));
    float band1 = gauss(d - band1Pos, mix(0.085, 0.15, u));
    float band2 = gauss(d - 0.05, 0.065) * (1.0 - u * 0.45);
    float baseGlow = exp(-max(d, 0.0) * 3.4);
    alpha = (band2 * 0.56 + band1 * 0.48 + baseGlow * 0.34) * poise;
    coreMix = clamp(band2 * 0.62 + band1 * 0.28, 0.0, 1.0);
  } else {
    // 补杠: focused inward-cinching lock collar on the single stacked tile.
    float sideSafe = 1.0 - smoothstep(uHalfBox.x + 0.12, uHalfBox.x + 0.30, abs(p.x));
    float cinchBase = max(1.0 - min(u / 0.38, 1.0), 0.0001);
    float cinch = mix(0.22, 0.035, 1.0 - pow(cinchBase, 2.5));
    float collar = gauss(d - cinch, mix(0.055, 0.032, min(u * 2.5, 1.0)));
    float seam = exp(-max(d, 0.0) * 11.0);
    vec2 cDelta = abs(p) - (uHalfBox + vec2(0.045, 0.045));
    float cornerDot = exp(-dot(cDelta, cDelta) / 0.015);
    alpha = sideSafe * (collar * 0.72 + seam * 0.34 + cornerDot * 0.56);
    coreMix = clamp(collar * 0.70 + cornerDot * 0.85, 0.0, 1.0);
  }

  float outAlpha = clamp(outside * planeMask * uIntensity * alpha, 0.0, 1.0);
  if (outAlpha <= 0.002) discard;
  vec3 col = mix(uEdgeColor, uCoreColor, coreMix);
  gl_FragColor = vec4(col, outAlpha);
}
`

const sparkVertex = /* glsl */ `
attribute vec4 aSpark;
varying vec2 vUv;
varying vec4 vSpark;
void main() {
  vUv = uv;
  vSpark = aSpark;
  vec4 mvPosition = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * mvPosition;
}
`

const sparkFragment = /* glsl */ `
uniform vec3 uCoreColor;
uniform vec3 uEdgeColor;
varying vec2 vUv;
varying vec4 vSpark;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r2 = dot(p, p);
  if (r2 >= 1.0) discard;
  float core = exp(-r2 * 7.5);
  float halo = pow(max(1.0 - r2, 0.0001), 2.2) * 0.42;
  float glint = exp(-(abs(p.x) * 4.5 + abs(p.y) * 2.4)) * 0.32;
  float alpha = clamp((core + halo + glint) * vSpark.x, 0.0, 1.0);
  if (alpha <= 0.002) discard;
  vec3 col = mix(uEdgeColor, uCoreColor, clamp(core + vSpark.z * 0.45, 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}
`

function isMeldKind(value: unknown): value is MeldKind {
  return value === '碰' || value === '明杠' || value === '暗杠' || value === '补杠'
}

function hash01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function extractTarget(action: Action, kind: MeldKind): Target | null {
  const poses: Pose[] = []
  for (const path of action.paths.values()) {
    if (path.kind === 'expose' && path.to.size > 0.1) poses.push(path.to)
  }
  if (!poses.length) return null

  // 补杠 focuses tightly on the single newly stacked tile even if extra
  // expose entries were ever supplied.
  let active = poses
  if (kind === '补杠' && poses.length > 1) {
    let top = poses[0]
    for (let i = 1; i < poses.length; i++) {
      if (poses[i].z > top.z) top = poses[i]
    }
    active = [top]
  }

  const yaw = active[0].yaw
  const rx = Math.cos(yaw)
  const ry = Math.sin(yaw)
  const fx = -ry
  const fy = rx

  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  let minBottomZ = Infinity
  let sizeSum = 0

  for (const pose of active) {
    const s = pose.size
    sizeSum += s
    const u = pose.x * rx + pose.y * ry
    const v = pose.x * fx + pose.y * fy
    minU = Math.min(minU, u - TILE_HALF_W * s)
    maxU = Math.max(maxU, u + TILE_HALF_W * s)
    minV = Math.min(minV, v - TILE_HALF_D * s)
    maxV = Math.max(maxV, v + TILE_HALF_D * s)
    const bottomZ = Math.max(0, pose.z - rest(pose.pitch, pose.roll) * s)
    minBottomZ = Math.min(minBottomZ, bottomZ)
  }

  const size = sizeSum / active.length
  const cu = (minU + maxU) * 0.5
  const cv = (minV + maxV) * 0.5
  const cx = cu * rx + cv * fx
  const cy = cu * ry + cv * fy
  const width = Math.max(size, maxU - minU)
  const depth = Math.max(size * 1.34, maxV - minV)
  const baseZ = minBottomZ + SURFACE_LIFT
  const tileTopZ = minBottomZ + TILE_THICK * size
  const seed = Math.abs(Math.round(cx * 3.7 + cy * 5.3 + yaw * 19 + active.length * 31)) + 1

  return { kind, cx, cy, baseZ, tileTopZ, yaw, width, depth, size, seed }
}

function buildSparks(target: Target, count: number, out: SparkSpec[]): number {
  const hw = target.width * 0.5 / target.size
  const hd = target.depth * 0.5 / target.size
  const baseSeed = target.seed * 17.3 + profiles[target.kind].mode * 41.1

  if (target.kind === '补杠') {
    for (let i = 0; i < count; i++) {
      const corner = i % 4
      const layer = Math.floor(i / 4)
      const sx = corner === 0 || corner === 3 ? 1 : -1
      const sy = corner < 2 ? 1 : -1
      const r1 = hash01(baseSeed + i * 7.13)
      const r2 = hash01(baseSeed + i * 13.7 + 3.1)
      // Bias outward along +/-V so sparks clear flanking lower tiles on +/-U.
      const nx = sx * 0.36
      const ny = sy * 0.93
      const norm = Math.hypot(nx, ny)
      const ux = nx / norm
      const uy = ny / norm
      const spec = out[i]
      spec.u = sx * (hw + 0.08 + layer * 0.04)
      spec.v = sy * (hd + 0.14 + r1 * 0.05)
      spec.nx = ux
      spec.ny = uy
      spec.tx = -uy
      spec.ty = ux
      spec.birth = layer * 0.09 + r1 * 0.06
      spec.life = 0.54 + r2 * 0.24
      spec.reach = 0.26 + r1 * 0.24
      spec.drift = (r2 - 0.5) * 0.10
      spec.z0 = 0.04 + r1 * 0.05
      spec.z1 = 0.24 + r2 * 0.18
      spec.len = 0.16 + r1 * 0.11
      spec.thick = 0.055 + r2 * 0.03
      spec.mix = 0.55 + r1 * 0.45
      spec.weight = layer === 0 ? 1 : 0.74
    }
    return count
  }

  const heavy = target.kind === '暗杠'
  const perimeter = 4 * (hw + hd)
  const margin = heavy ? 0.22 : 0.16

  for (let i = 0; i < count; i++) {
    const r1 = hash01(baseSeed + i * 11.17)
    const r2 = hash01(baseSeed + i * 19.31 + 5.7)
    const r3 = hash01(baseSeed + i * 29.73 + 9.2)
    // Stratified perimeter placement ensures balanced framing without clumping.
    const pos = ((i + 0.25 + r1 * 0.5) / count) * perimeter
    let u = 0
    let v = 0
    let nx = 0
    let ny = 1
    if (pos < 2 * hw) {
      u = -hw + pos
      v = hd + margin
      nx = (u / Math.max(hw, 0.5)) * 0.32
      ny = 1
    } else if (pos < 2 * hw + 2 * hd) {
      u = hw + margin
      v = hd - (pos - 2 * hw)
      nx = 1
      ny = (v / Math.max(hd, 0.5)) * 0.32
    } else if (pos < 4 * hw + 2 * hd) {
      u = hw - (pos - 2 * hw - 2 * hd)
      v = -hd - margin
      nx = (u / Math.max(hw, 0.5)) * 0.32
      ny = -1
    } else {
      u = -hw - margin
      v = -hd + (pos - 4 * hw - 2 * hd)
      nx = -1
      ny = (v / Math.max(hd, 0.5)) * 0.32
    }
    const norm = Math.hypot(nx, ny)
    const ux = nx / norm
    const uy = ny / norm
    const spec = out[i]
    spec.u = u
    spec.v = v
    spec.nx = ux
    spec.ny = uy
    spec.tx = -uy
    spec.ty = ux
    spec.birth = heavy ? 0.04 + r1 * 0.16 : 0.02 + r1 * 0.24
    spec.life = heavy ? 0.58 + r2 * 0.20 : 0.48 + r2 * 0.26
    spec.reach = heavy ? 0.22 + r2 * 0.22 : 0.38 + r2 * 0.46
    spec.drift = heavy ? (r3 - 0.5) * 0.08 : 0.16 + r3 * 0.18
    spec.z0 = heavy ? 0.03 + r1 * 0.04 : 0.06 + r1 * 0.08
    spec.z1 = heavy ? 0.14 + r3 * 0.14 : 0.26 + r3 * 0.26
    spec.len = heavy ? 0.15 + r2 * 0.10 : 0.18 + r2 * 0.16
    spec.thick = heavy ? 0.075 + r3 * 0.04 : 0.055 + r3 * 0.04
    spec.mix = heavy ? 0.25 + r1 * 0.4 : 0.45 + r1 * 0.55
    spec.weight = 0.72 + r3 * 0.28
  }
  return count
}

function envelope(kind: MeldKind, u: number): number {
  const t = clamp(u)
  if (kind === '暗杠') {
    const rise = 0.22 + 0.78 * ease(t / 0.16)
    const fall = Math.pow(1 - t, 1.45)
    return rise * fall
  }
  if (kind === '碰') {
    const rise = 0.36 + 0.64 * ease(t / 0.10)
    const fall = Math.pow(1 - t, 1.95)
    return rise * fall
  }
  if (kind === '补杠') {
    const rise = 0.30 + 0.70 * ease(t / 0.12)
    const fall = Math.pow(1 - t, 1.75)
    return rise * fall
  }
  // 明杠
  const rise = 0.30 + 0.70 * ease(t / 0.11)
  const fall = Math.pow(1 - t, 1.55)
  return rise * fall
}

export function meldLight(scene: Scene, detail: Detail): MeldLight {
  const root = new Group()
  root.name = 'meldLight'
  root.visible = false
  scene.add(root)

  const rimGeo = new PlaneGeometry(1, 1)
  const rimUniforms = {
    uPlaneSize: { value: new Vector2(1, 1) },
    uHalfBox: { value: new Vector2(0.5, 0.67) },
    uProgress: { value: 0 },
    uMode: { value: 0 },
    uIntensity: { value: 0 },
    uCoreColor: { value: new Color('#fff7e2') },
    uEdgeColor: { value: new Color('#e5c172') },
  }
  const rimMat = new ShaderMaterial({
    vertexShader: rimVertex,
    fragmentShader: rimFragment,
    uniforms: rimUniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: FrontSide,
    toneMapped: false,
  })
  const rimMesh = new Mesh(rimGeo, rimMat)
  rimMesh.name = 'meldRim'
  rimMesh.renderOrder = 2
  rimMesh.castShadow = false
  rimMesh.receiveShadow = false
  rimMesh.frustumCulled = false
  rimMesh.visible = false
  root.add(rimMesh)

  const maxSparks = detail === 'ultra' ? 18 : 10
  const sparkGeo = new PlaneGeometry(1, 1)
  const sparkData = new Float32Array(maxSparks * 4)
  const sparkAttr = new InstancedBufferAttribute(sparkData, 4).setUsage(DynamicDrawUsage)
  sparkGeo.setAttribute('aSpark', sparkAttr)

  const sparkUniforms = {
    uCoreColor: { value: new Color('#fff6d4') },
    uEdgeColor: { value: new Color('#eda83a') },
  }
  const sparkMat = new ShaderMaterial({
    vertexShader: sparkVertex,
    fragmentShader: sparkFragment,
    uniforms: sparkUniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: FrontSide,
    toneMapped: false,
  })
  const sparkMesh = new InstancedMesh(sparkGeo, sparkMat, maxSparks)
  sparkMesh.name = 'meldSparks'
  sparkMesh.count = 0
  sparkMesh.instanceMatrix.setUsage(DynamicDrawUsage)
  sparkMesh.renderOrder = 3
  sparkMesh.castShadow = false
  sparkMesh.receiveShadow = false
  sparkMesh.frustumCulled = false
  sparkMesh.visible = false
  root.add(sparkMesh)

  const specs: SparkSpec[] = Array.from({ length: maxSparks }, () => ({
    u: 0, v: 0, nx: 0, ny: 1, tx: -1, ty: 0,
    birth: 0, life: 0.5, reach: 0.4, drift: 0, z0: 0.06, z1: 0.28,
    len: 0.2, thick: 0.06, mix: 0.5, weight: 1,
  }))
  const scratch = new Object3D()

  let disposed = false
  let showing = false
  let lastAction: Action | null = null
  let lastKind: string | undefined
  let lastPathSize = -1
  let cached: Target | null = null
  let cachedSparks = 0

  function hide() {
    if (!showing) return
    showing = false
    root.visible = false
    rimMesh.visible = false
    sparkMesh.visible = false
    sparkMesh.count = 0
    rimUniforms.uIntensity.value = 0
  }

  function show(action: Action | null, elapsed: number) {
    if (disposed) return
    if (!action || !Number.isFinite(elapsed) || !Number.isFinite(action.impact)) {
      hide()
      return
    }
    const kind = action.score?.kind
    if (!isMeldKind(kind)) {
      hide()
      return
    }
    const profile = profiles[kind]
    const t = elapsed - action.impact
    if (t < 0 || t >= profile.duration || t >= MELD_MAX_MS) {
      hide()
      return
    }

    if (action !== lastAction || kind !== lastKind || action.paths.size !== lastPathSize) {
      lastAction = action
      lastKind = kind
      lastPathSize = action.paths.size
      cached = extractTarget(action, kind)
      const desired = detail === 'ultra' ? profile.sparksUltra : profile.sparksHd
      const count = cached ? Math.min(maxSparks, desired) : 0
      cachedSparks = cached && count > 0 ? buildSparks(cached, count, specs) : 0
    }

    if (!cached) {
      hide()
      return
    }

    const u = t / profile.duration
    const env = envelope(kind, u)
    if (env <= 0.001) {
      hide()
      return
    }

    const s = cached.size
    const planeW = cached.width + 2 * profile.padX * s
    const planeH = cached.depth + 2 * profile.padY * s

    showing = true
    root.visible = true
    rimMesh.visible = true
    rimMesh.position.set(cached.cx, cached.cy, cached.baseZ)
    rimMesh.rotation.set(0, 0, cached.yaw)
    rimMesh.scale.set(planeW, planeH, 1)

    rimUniforms.uPlaneSize.value.set(planeW / s, planeH / s)
    rimUniforms.uHalfBox.value.set((cached.width * 0.5) / s, (cached.depth * 0.5) / s)
    rimUniforms.uProgress.value = u
    rimUniforms.uMode.value = profile.mode
    rimUniforms.uIntensity.value = profile.intensity * env
    rimUniforms.uCoreColor.value.copy(profile.core)
    rimUniforms.uEdgeColor.value.copy(profile.edge)

    if (cachedSparks <= 0) {
      sparkMesh.visible = false
      sparkMesh.count = 0
      return
    }

    const rx = Math.cos(cached.yaw)
    const ry = Math.sin(cached.yaw)
    const fx = -ry
    const fy = rx
    // Keep every spark strictly beneath the tile top face so angled sightlines
    // never cross over engraved faces or concealed backs.
    const maxAllowedZ = cached.tileTopZ - 0.04 * s
    let drawn = 0

    for (let i = 0; i < cachedSparks; i++) {
      const sp = specs[i]
      const a = (u - sp.birth) / sp.life
      if (a <= 0 || a >= 1) continue

      const travel = 1 - Math.pow(1 - a, 2.2)
      const lu = sp.u + sp.nx * sp.reach * travel + sp.tx * sp.drift * a
      const lv = sp.v + sp.ny * sp.reach * travel + sp.ty * sp.drift * a
      const wx = cached.cx + (lu * rx + lv * fx) * s
      const wy = cached.cy + (lu * ry + lv * fy) * s
      const wz = Math.min(maxAllowedZ, cached.baseZ + (sp.z0 + (sp.z1 - sp.z0) * ease(a)) * s)

      const vx = sp.nx * sp.reach * 2.2 * Math.pow(1 - a, 1.2) + sp.tx * sp.drift
      const vy = sp.ny * sp.reach * 2.2 * Math.pow(1 - a, 1.2) + sp.ty * sp.drift
      const localAngle = Math.atan2(vy, vx)
      const fade = ease(a / 0.16) * Math.pow(1 - a, 1.55) * (1 - Math.pow(u, 3))
      const alpha = profile.sparkPeak * sp.weight * fade
      if (alpha <= 0.004) continue

      const taper = 0.45 + 0.55 * (1 - a)
      scratch.position.set(wx, wy, wz)
      scratch.rotation.set(0, 0, cached.yaw + localAngle)
      scratch.scale.set(sp.len * s * taper * 1.3, Math.max(2.4,sp.thick * s * 1.46) * (0.65 + 0.35 * taper), 1)
      scratch.updateMatrix()
      sparkMesh.setMatrixAt(drawn, scratch.matrix)

      const offset = drawn * 4
      sparkData[offset] = alpha
      sparkData[offset + 1] = taper
      sparkData[offset + 2] = sp.mix
      sparkData[offset + 3] = 0
      drawn++
    }

    sparkMesh.count = drawn
    sparkMesh.visible = drawn > 0
    if (drawn > 0) {
      sparkUniforms.uCoreColor.value.copy(profile.sparkCore)
      sparkUniforms.uEdgeColor.value.copy(profile.sparkEdge)
      sparkMesh.instanceMatrix.needsUpdate = true
      sparkAttr.needsUpdate = true
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    showing = true
    hide()
    lastAction = null
    cached = null
    cachedSparks = 0
    root.removeFromParent()
    rimGeo.dispose()
    rimMat.dispose()
    sparkMesh.dispose()
    sparkGeo.dispose()
    sparkMat.dispose()
  }

  return { show, dispose }
}
