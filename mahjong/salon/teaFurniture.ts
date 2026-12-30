import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { canvas, texture } from './atlas'
import type { Detail } from './preferences'

export interface TeaFurniture {
  chairs: Group[]
  cabinet: Group
  dispose: () => void
}

interface AoOptions {
  tint?: Color | string
  aoFloor?: number
  aoFloorHeight?: number
  aoUnder?: number
  aoMul?: number
  topLift?: number
}

const WHITE = new Color('#ffffff')
const UP_Z = new Vector3(0, 0, 1)

function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 4294967296
  }
}

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v))
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function xform(
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
) {
  const m = new Matrix4()
  const q = new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'XYZ'))
  return m.compose(new Vector3(x, y, z), q, new Vector3(sx, sy, sz))
}

function orientCylinder(
  rTop: number,
  rBottom: number,
  height: number,
  radialSegments: number,
  heightSegments = 1,
  openEnded = false,
) {
  const g = new CylinderGeometry(
    rTop,
    rBottom,
    height,
    radialSegments,
    heightSegments,
    openEnded,
  )
  g.rotateX(Math.PI / 2)
  return g
}

// LatheGeometry revolves (r, y) around +Y. Rotating +PI/2 around X maps +Y to +Z;
// rotating PI around Z places the UV centre (u = 0.5) on the front -Y face and
// hides the seam on the rear +Y face.
function orientLathe(points: Array<[number, number]>, segments: number) {
  const g = new LatheGeometry(
    points.map(([r, z]) => new Vector2(Math.max(0.0006, r), z)),
    segments,
  )
  g.rotateX(Math.PI / 2)
  g.rotateZ(Math.PI)
  return g
}

// Collects heterogeneous BufferGeometries, normalises attributes to non-indexed
// (position, normal, uv, color), bakes lightweight ambient occlusion into vertex
// colours, and merges them into a single draw call.
class GeometryBatch {
  private parts: BufferGeometry[] = []

  add(source: BufferGeometry, matrix?: Matrix4, opts: AoOptions = {}) {
    const g = source.index ? source.toNonIndexed() : source.clone()
    source.dispose()

    if (matrix) g.applyMatrix4(matrix)
    if (!g.getAttribute('normal')) g.computeVertexNormals()

    const pos = g.getAttribute('position')
    const norm = g.getAttribute('normal')
    if (!g.getAttribute('uv')) {
      const uvs = new Float32Array(pos.count * 2)
      for (let i = 0; i < pos.count; i++) {
        uvs[i * 2] = pos.getX(i) + pos.getY(i)
        uvs[i * 2 + 1] = pos.getZ(i)
      }
      g.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    }

    // Strip any extraneous attributes so mergeGeometries never rejects a mismatch.
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
        g.deleteAttribute(key)
      }
    }

    const baseColor = opts.tint
      ? opts.tint instanceof Color
        ? opts.tint
        : new Color(opts.tint)
      : WHITE
    const existingColor = g.getAttribute('color')
    const aoFloor = opts.aoFloor ?? 0.72
    const aoFloorHeight = opts.aoFloorHeight ?? 0.14
    const aoUnder = opts.aoUnder ?? 0.8
    const aoMul = opts.aoMul ?? 1
    const topLift = opts.topLift ?? 0.04

    const colors = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i)
      const nz = norm.getZ(i)
      const floorFactor =
        aoFloorHeight > 0
          ? aoFloor + (1 - aoFloor) * smoothstep(0, aoFloorHeight, z)
          : 1
      const hemiFactor =
        nz < 0 ? aoUnder + (1 - aoUnder) * (1 + nz) : 1 + topLift * nz
      const shade = floorFactor * hemiFactor * aoMul
      const er = existingColor ? existingColor.getX(i) : 1
      const eg = existingColor ? existingColor.getY(i) : 1
      const eb = existingColor ? existingColor.getZ(i) : 1
      colors[i * 3] = clamp01(baseColor.r * er * shade)
      colors[i * 3 + 1] = clamp01(baseColor.g * eg * shade)
      colors[i * 3 + 2] = clamp01(baseColor.b * eb * shade)
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3))
    this.parts.push(g)
  }

  build(): BufferGeometry {
    if (!this.parts.length) return new BufferGeometry()
    const merged = mergeGeometries(this.parts, false)
    for (const p of this.parts) p.dispose()
    this.parts.length = 0
    if (!merged) throw new Error('teaFurniture: mergeGeometries failed')
    return merged
  }
}

// Builds a smooth closed tube with a custom elliptical cross-section that can
// vary along the spine (used for the Ming horseshoe crest rail & rolled tips).
function loftEllipticalSpine(
  curve: CatmullRomCurve3,
  steps: number,
  radialSegments: number,
  radiusAt: (u: number) => [rx: number, rz: number],
  capEnds = true,
) {
  const verts: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  const frames = curve.computeFrenetFrames(steps, false)
  const pts = curve.getPoints(steps)
  const binormal = new Vector3()
  const side = new Vector3()
  const up = new Vector3()
  const v = new Vector3()

  // Build consistent Z-biased frames so the flattened oval crest stays horizontal.
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const t = frames.tangents[i]
    side.crossVectors(t, UP_Z)
    if (side.lengthSq() < 1e-4) {
      side.set(1, 0, 0)
    } else {
      side.normalize()
    }
    up.crossVectors(side, t).normalize()
    if (up.z < 0) {
      up.negate()
      side.negate()
    }
    binormal.copy(side)

    const [rSide, rUp] = radiusAt(u)
    const p = pts[i]

    for (let j = 0; j <= radialSegments; j++) {
      const phi = (j / radialSegments) * Math.PI * 2
      const cs = Math.cos(phi)
      const sn = Math.sin(phi)
      v.copy(p)
        .addScaledVector(binormal, cs * rSide)
        .addScaledVector(up, sn * rUp)
      verts.push(v.x, v.y, v.z)
      uvs.push(u * 4, j / radialSegments)
    }
  }

  const stride = radialSegments + 1
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j
      const b = (i + 1) * stride + j
      const c = (i + 1) * stride + j + 1
      const d = i * stride + j + 1
      indices.push(a, b, d, b, c, d)
    }
  }

  if (capEnds) {
    // Rounded hemispherical end caps at u = 0 and u = 1.
    for (const end of [0, steps]) {
      const p = pts[end]
      const t = frames.tangents[end].clone().multiplyScalar(end === 0 ? -1 : 1)
      const [rSide, rUp] = radiusAt(end === 0 ? 0 : 1)
      const tipIdx = verts.length / 3
      const tip = p.clone().addScaledVector(t, Math.min(rSide, rUp) * 0.72)
      verts.push(tip.x, tip.y, tip.z)
      uvs.push(end === 0 ? 0 : 4, 0.5)
      const ringBase = end * stride
      for (let j = 0; j < radialSegments; j++) {
        if (end === 0) {
          indices.push(tipIdx, ringBase + j, ringBase + j + 1)
        } else {
          indices.push(tipIdx, ringBase + j + 1, ringBase + j)
        }
      }
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Builds a Ming S-curved central back splat (三弯靠背板) with subtle transverse
// crowning and crisp beveled edges.
function createBackSplat(steps: number) {
  const spine = new CatmullRomCurve3([
    new Vector3(0, 0.194, 0.442),
    new Vector3(0, 0.172, 0.565),
    new Vector3(0, 0.174, 0.695),
    new Vector3(0, 0.198, 0.845),
    new Vector3(0, 0.224, 0.996),
  ])

  const profile: Array<[number, number]> = [
    [-1.0, -0.32],
    [-0.96, 0.35],
    [-0.5, 0.58],
    [0.0, 0.64],
    [0.5, 0.58],
    [0.96, 0.35],
    [1.0, -0.32],
    [0.94, -0.52],
    [0.0, -0.48],
    [-0.94, -0.52],
  ]

  const pts = spine.getPoints(steps)
  const tangents = spine.computeFrenetFrames(steps, false).tangents
  const verts: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const cols: number[] = []
  const ringLen = profile.length + 1

  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const p = pts[i]
    const tang = tangents[i]
    // Forward normal points roughly toward -Y (into sitter's back).
    const fwd = new Vector3(0, -tang.z, tang.y).normalize()
    const halfW = 0.078 - 0.011 * u + 0.004 * Math.sin(u * Math.PI)
    const thick = 0.0125 * (1 - 0.12 * u)

    for (let j = 0; j < ringLen; j++) {
      const [px, py] = profile[j % profile.length]
      // Slight raised oval relief medallion in the upper third of the front face.
      const mu = (u - 0.67) / 0.145
      const mx = px / 0.66
      const medDist = mu * mu + mx * mx
      let relief = 0
      let shade = 1
      if (py > 0 && medDist < 1.15) {
        const ring = Math.exp(-Math.pow((Math.sqrt(medDist) - 0.88) / 0.13, 2))
        const inner = medDist < 0.82 ? 0.55 + 0.45 * Math.cos(Math.sqrt(medDist) * Math.PI * 1.15) : 0
        relief = 0.0036 * ring + 0.0022 * inner
        shade = 1 + 0.06 * ring - 0.12 * smoothstep(0.75, 0.98, Math.sqrt(medDist)) * (1 - ring)
      }
      const x = px * halfW
      const offset = py * thick + relief
      verts.push(p.x + x, p.y + fwd.y * offset, p.z + fwd.z * offset)
      uvs.push(0.5 + px * 0.42, u * 1.8)
      cols.push(shade, shade, shade)
    }
  }

  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < profile.length; j++) {
      const a = i * ringLen + j
      const b = (i + 1) * ringLen + j
      const c = (i + 1) * ringLen + j + 1
      const d = i * ringLen + j + 1
      indices.push(a, d, b, b, d, c)
    }
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Softly crowned silk brocade seat cushion sitting inside the recessed Ming frame.
function createCushionGeometry(
  wFront: number,
  wBack: number,
  depth: number,
  height: number,
  segX: number,
  segY: number,
) {
  const verts: number[] = []
  const uvs: number[] = []
  const cols: number[] = []
  const indices: number[] = []

  // Top + rounded sides in one continuous heightfield loft down to the base skirt.
  const rows = segY + 2
  const colsCount = segX + 1
  for (let iy = 0; iy < rows; iy++) {
    const isSkirt = iy === rows - 1
    const v = isSkirt ? 1 : iy / segY
    const yn = v * 2 - 1 // -1 front, +1 back
    const wAtY = wFront + (wBack - wFront) * v
    for (let ix = 0; ix < colsCount; ix++) {
      const u = ix / segX
      const xn = u * 2 - 1
      const rEdge = Math.max(Math.abs(xn), Math.abs(yn))
      // Soft pillowed superellipse crown with gently tucked corners.
      const domeX = Math.cos(xn * Math.PI * 0.5)
      const domeY = Math.cos(yn * Math.PI * 0.5)
      const crown = Math.pow(Math.max(0, domeX * domeY), 0.36)
      const pinch = 1 - 0.035 * Math.pow(Math.abs(xn * yn), 1.5)
      const crease =
        0.0014 *
        Math.sin(xn * Math.PI * 3) *
        Math.sin(yn * Math.PI * 2) *
        (1 - rEdge)
      const z = isSkirt ? 0 : height * (0.18 + 0.82 * crown) + crease
      const x = xn * (wAtY * 0.5) * pinch
      const y = yn * (depth * 0.5) * pinch
      verts.push(x, y, z)
      uvs.push(u, v)
      // Subtle baked perimeter contact shading where silk meets hardwood frame.
      const edgeAo = 0.72 + 0.28 * (1 - smoothstep(0.68, 1.0, rEdge))
      cols.push(edgeAo, edgeAo, edgeAo)
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * colsCount + ix
      const b = a + 1
      const c = (iy + 1) * colsCount + ix
      const d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }

  // Side vertical skirt around all four outer edges so cushion never looks paper-thin.
  const baseStart = verts.length / 3
  const ringIndices: number[] = []
  for (let ix = 0; ix <= segX; ix++) ringIndices.push(ix) // front edge
  for (let iy = 1; iy <= segY; iy++) ringIndices.push(iy * colsCount + segX) // right edge
  for (let ix = segX - 1; ix >= 0; ix--) ringIndices.push(segY * colsCount + ix) // back edge
  for (let iy = segY - 1; iy >= 0; iy--) ringIndices.push(iy * colsCount) // left edge

  for (let k = 0; k < ringIndices.length; k++) {
    const idx = ringIndices[k]
    verts.push(verts[idx * 3] * 0.992, verts[idx * 3 + 1] * 0.992, 0)
    uvs.push(uvs[idx * 2], uvs[idx * 2 + 1])
    cols.push(0.62, 0.62, 0.62)
  }
  for (let k = 0; k < ringIndices.length - 1; k++) {
    const topA = ringIndices[k]
    const topB = ringIndices[k + 1]
    const botA = baseStart + k
    const botB = baseStart + k + 1
    indices.push(topA, botA, topB, topB, botA, botB)
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setAttribute('color', new Float32BufferAttribute(cols, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Graceful arched lanceolate bamboo leaf blade with central midrib fold.
function createBambooLeaf(length: number, width: number, arch: number) {
  const segs = 4
  const verts: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const w = Math.sin(Math.pow(t, 0.72) * Math.PI) * width * 0.5
    const x = t * length
    const z = Math.sin(t * Math.PI * 0.78) * arch - t * t * arch * 0.85
    const fold = w * 0.16
    // Left edge, centre midrib, right edge
    verts.push(x, -w, z + fold, x, 0, z, x, w, z + fold)
    uvs.push(t, 0, t, 0.5, t, 1)
  }

  for (let i = 0; i < segs; i++) {
    const r = i * 3
    const n = (i + 1) * 3
    indices.push(r, r + 1, n, r + 1, n + 1, n)
    indices.push(r + 1, r + 2, n + 1, r + 2, n + 2, n + 1)
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures (matching mahjong/art/venues/tea.webp palette)
// ---------------------------------------------------------------------------

function createRosewoodMaps(detail: Detail) {
  const w = detail === 'ultra' ? 512 : 256
  const h = detail === 'ultra' ? 512 : 256
  const col = canvas(w, h)
  const bmp = canvas(w, h)
  const rand = seeded(47191)

  const grad = col.createLinearGradient(0, 0, w, 0)
  grad.addColorStop(0, '#5a311c')
  grad.addColorStop(0.28, '#6e3d23')
  grad.addColorStop(0.55, '#552d19')
  grad.addColorStop(0.82, '#693920')
  grad.addColorStop(1, '#5a311c')
  col.fillStyle = grad
  col.fillRect(0, 0, w, h)

  bmp.fillStyle = '#808080'
  bmp.fillRect(0, 0, w, h)

  // Deep organic huanghuali / suanzhi grain fibers & cathedral ripples.
  const lines = detail === 'ultra' ? 320 : 180
  for (let i = 0; i < lines; i++) {
    const y0 = (i / lines) * h
    const amp = 4 + rand() * 14
    const phase = rand() * Math.PI * 2
    const dark = rand() > 0.34
    col.strokeStyle = dark
      ? `rgba(28, 12, 6, ${0.14 + rand() * 0.22})`
      : `rgba(176, 114, 66, ${0.09 + rand() * 0.14})`
    col.lineWidth = 0.6 + rand() * 2.1
    col.beginPath()
    col.moveTo(0, y0)
    col.bezierCurveTo(
      w * 0.33,
      y0 + Math.sin(phase) * amp,
      w * 0.66,
      y0 - Math.cos(phase * 1.3) * amp,
      w,
      y0,
    )
    col.stroke()

    bmp.strokeStyle = dark ? 'rgba(42,42,42,0.22)' : 'rgba(205,205,205,0.14)'
    bmp.lineWidth = col.lineWidth * 0.85
    bmp.beginPath()
    bmp.moveTo(0, y0)
    bmp.bezierCurveTo(
      w * 0.33,
      y0 + Math.sin(phase) * amp,
      w * 0.66,
      y0 - Math.cos(phase * 1.3) * amp,
      w,
      y0,
    )
    bmp.stroke()
  }

  // Fine hardwood vessel pores.
  const pores = detail === 'ultra' ? 1100 : 500
  for (let i = 0; i < pores; i++) {
    const px = rand() * w
    const py = rand() * h
    const len = 3 + rand() * 10
    col.fillStyle = 'rgba(20, 8, 4, 0.18)'
    col.fillRect(px, py, len, 1)
    bmp.fillStyle = 'rgba(30, 30, 30, 0.26)'
    bmp.fillRect(px, py, len, 1)
  }

  const map = texture(col.canvas)
  map.wrapS = map.wrapT = RepeatWrapping
  const bump = texture(bmp.canvas, true)
  bump.wrapS = bump.wrapT = RepeatWrapping
  return { map, bump }
}

// Recessed Jiangnan carved rosewood cabinet door panels (inspired by tea.webp).
function createCarvedPanelMaps(detail: Detail) {
  const s = detail === 'ultra' ? 512 : 256
  const col = canvas(s, s)
  const bmp = canvas(s, s)
  const rand = seeded(91827)

  // Warm recessed rosewood base with deep perimeter vignette.
  const bg = col.createRadialGradient(s * 0.5, s * 0.45, s * 0.08, s * 0.5, s * 0.5, s * 0.72)
  bg.addColorStop(0, '#683920')
  bg.addColorStop(0.68, '#4e2916')
  bg.addColorStop(1, '#2b140a')
  col.fillStyle = bg
  col.fillRect(0, 0, s, s)

  bmp.fillStyle = '#565656'
  bmp.fillRect(0, 0, s, s)

  // Subtle vertical wood grain.
  for (let i = 0; i < 120; i++) {
    const x = rand() * s
    col.strokeStyle =
      i % 2 ? 'rgba(26,11,5,0.16)' : 'rgba(154,96,54,0.10)'
    col.lineWidth = 0.8 + rand() * 1.4
    col.beginPath()
    col.moveTo(x, 0)
    col.bezierCurveTo(x + 4, s * 0.35, x - 4, s * 0.65, x, s)
    col.stroke()
  }

  // Carved inner corner-fret border (拐子纹边框).
  const drawBorder = (ctx: CanvasRenderingContext2D, stroke: string, width: number, inset: number) => {
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2)
    const c = s * 0.14
    for (const [ox, oy, sx, sy] of [
      [inset, inset, 1, 1],
      [s - inset, inset, -1, 1],
      [inset, s - inset, 1, -1],
      [s - inset, s - inset, -1, -1],
    ]) {
      ctx.beginPath()
      ctx.moveTo(ox + sx * c, oy)
      ctx.lineTo(ox + sx * c, oy + sy * c * 0.55)
      ctx.lineTo(ox + sx * c * 0.55, oy + sy * c * 0.55)
      ctx.lineTo(ox + sx * c * 0.55, oy + sy * c)
      ctx.lineTo(ox, oy + sy * c)
      ctx.stroke()
    }
  }

  // Shadow underneath carved border, then raised highlight.
  drawBorder(col, 'rgba(18,7,3,0.62)', s * 0.022, s * 0.082)
  drawBorder(col, '#7d4a2b', s * 0.014, s * 0.075)
  drawBorder(bmp, '#d8d8d8', s * 0.018, s * 0.076)

  // Classical relief carving: gnarled plum branch, blossoms & ruyi scroll.
  const drawMotif = (
    ctx: CanvasRenderingContext2D,
    dx: number,
    dy: number,
    branchCol: string,
    petalCol: string,
    widthMul = 1,
  ) => {
    ctx.save()
    ctx.translate(dx, dy)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = branchCol
    ctx.lineWidth = s * 0.024 * widthMul
    ctx.beginPath()
    ctx.moveTo(s * 0.22, s * 0.78)
    ctx.bezierCurveTo(s * 0.36, s * 0.64, s * 0.44, s * 0.54, s * 0.62, s * 0.48)
    ctx.bezierCurveTo(s * 0.72, s * 0.44, s * 0.77, s * 0.36, s * 0.74, s * 0.25)
    ctx.stroke()

    ctx.lineWidth = s * 0.016 * widthMul
    ctx.beginPath()
    ctx.moveTo(s * 0.42, s * 0.58)
    ctx.bezierCurveTo(s * 0.34, s * 0.45, s * 0.28, s * 0.34, s * 0.34, s * 0.23)
    ctx.stroke()

    ctx.beginPath()
    ctx.moveTo(s * 0.56, s * 0.50)
    ctx.bezierCurveTo(s * 0.66, s * 0.58, s * 0.73, s * 0.66, s * 0.78, s * 0.74)
    ctx.stroke()

    // Carved 5-petal plum blossoms along the boughs.
    const flowers: Array<[number, number, number]> = [
      [0.34, 0.27, 0.045],
      [0.54, 0.46, 0.056],
      [0.72, 0.31, 0.042],
      [0.31, 0.64, 0.038],
      [0.68, 0.62, 0.040],
      [0.46, 0.33, 0.032],
    ]
    ctx.fillStyle = petalCol
    for (const [fx, fy, fr] of flowers) {
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2 - 0.3
        ctx.beginPath()
        ctx.arc(
          s * fx + Math.cos(a) * s * fr * 0.72,
          s * fy + Math.sin(a) * s * fr * 0.72,
          s * fr * 0.48,
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
    }
    ctx.restore()
  }

  // Cast relief shadow, mid carving body, and upper-left satin wood highlight.
  drawMotif(col, s * 0.009, s * 0.012, 'rgba(18,7,3,0.68)', 'rgba(18,7,3,0.64)', 1.12)
  drawMotif(col, 0, 0, '#784426', '#8a5332', 1.0)
  drawMotif(col, -s * 0.004, -s * 0.004, '#9b633c', '#a97147', 0.58)

  drawMotif(bmp, 0, 0, '#dcdcdc', '#f0f0f0', 1.05)

  // Soft outer frame shadow to deepen the recessed floating panel.
  for (let k = 0; k < 10; k++) {
    col.strokeStyle = `rgba(14, 5, 2, ${0.34 * Math.exp(-k * 0.25)})`
    col.lineWidth = s * 0.012
    col.strokeRect(k * 2, k * 2, s - k * 4, s - k * 4)
  }

  return {
    map: texture(col.canvas),
    bump: texture(bmp.canvas, true),
  }
}

// Muted sage-celadon Jiangnan silk brocade cushion (echoing tea.webp chairs).
function createBrocadeMaps(detail: Detail) {
  const s = detail === 'ultra' ? 512 : 256
  const col = canvas(s, s)
  const bmp = canvas(s, s)

  const base = col.createRadialGradient(s * 0.5, s * 0.46, s * 0.05, s * 0.5, s * 0.5, s * 0.72)
  base.addColorStop(0, '#6a7c64')
  base.addColorStop(0.72, '#556651')
  base.addColorStop(1, '#3b4838')
  col.fillStyle = base
  col.fillRect(0, 0, s, s)

  bmp.fillStyle = '#808080'
  bmp.fillRect(0, 0, s, s)

  // Subtle woven silk twill grid.
  const step = detail === 'ultra' ? 4 : 3
  col.fillStyle = 'rgba(225, 220, 192, 0.05)'
  bmp.fillStyle = 'rgba(195, 195, 195, 0.22)'
  for (let y = 0; y < s; y += step) {
    col.fillRect(0, y, s, 1)
    bmp.fillRect(0, y, s, 1)
  }
  col.fillStyle = 'rgba(22, 30, 20, 0.055)'
  for (let x = 0; x < s; x += step) {
    col.fillRect(x, 0, 1, s)
  }

  // Woven muted antique-gold peony & leaf damask repeat.
  const drawRosette = (cx: number, cy: number, r: number) => {
    col.save()
    col.translate(cx, cy)
    bmp.save()
    bmp.translate(cx, cy)

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      col.save()
      col.rotate(a)
      col.fillStyle = i % 2 ? 'rgba(182, 174, 134, 0.36)' : 'rgba(155, 154, 118, 0.26)'
      col.beginPath()
      col.ellipse(r * 0.52, 0, r * 0.42, r * 0.2, 0, 0, Math.PI * 2)
      col.fill()
      col.restore()

      bmp.save()
      bmp.rotate(a)
      bmp.fillStyle = 'rgba(195, 195, 195, 0.24)'
      bmp.beginPath()
      bmp.ellipse(r * 0.52, 0, r * 0.38, r * 0.17, 0, 0, Math.PI * 2)
      bmp.fill()
      bmp.restore()
    }
    col.fillStyle = 'rgba(202, 189, 142, 0.42)'
    col.beginPath()
    col.arc(0, 0, r * 0.18, 0, Math.PI * 2)
    col.fill()

    // Scrolling sage leaves flanking the peony.
    col.strokeStyle = 'rgba(164, 166, 128, 0.28)'
    col.lineWidth = r * 0.09
    for (const sign of [-1, 1]) {
      col.beginPath()
      col.moveTo(sign * r * 0.65, 0)
      col.quadraticCurveTo(sign * r * 1.15, -r * 0.45, sign * r * 1.38, r * 0.15)
      col.stroke()
    }

    col.restore()
    bmp.restore()
  }

  const grid = [
    [0.5, 0.5, 0.15],
    [0.22, 0.24, 0.115],
    [0.78, 0.24, 0.115],
    [0.22, 0.76, 0.115],
    [0.78, 0.76, 0.115],
  ] as const
  for (const [gx, gy, gr] of grid) {
    drawRosette(s * gx, s * gy, s * gr)
  }

  // Dark piping border around the outer perimeter.
  col.strokeStyle = 'rgba(32, 42, 30, 0.65)'
  col.lineWidth = s * 0.025
  col.strokeRect(s * 0.015, s * 0.015, s * 0.97, s * 0.97)

  return {
    map: texture(col.canvas),
    bump: texture(bmp.canvas, true),
  }
}

// Jingdezhen Ming Blue-and-White Porcelain Meiping texture (青花梅瓶).
// Canvas y = 0 corresponds to Lathe v = 1 (top lip); y = h is v = 0 (foot).
function createMeipingMap(detail: Detail) {
  const w = detail === 'ultra' ? 1024 : 512
  const h = detail === 'ultra' ? 512 : 256
  const ctx = canvas(w, h)
  const rand = seeded(60211)

  // Antique warm off-white porcelain glaze with soft vertical shading.
  const glaze = ctx.createLinearGradient(0, 0, 0, h)
  glaze.addColorStop(0, '#c8c5bc')
  glaze.addColorStop(0.08, '#e3e0d6')
  glaze.addColorStop(0.35, '#ebe8df')
  glaze.addColorStop(0.75, '#dddad0')
  glaze.addColorStop(1, '#bbb6aa')
  ctx.fillStyle = glaze
  ctx.fillRect(0, 0, w, h)

  const cobaltDark = '#213966'
  const cobaltMid = '#34558b'
  const cobaltWash = 'rgba(66, 98, 148, 0.42)'

  // Horizontal double cobalt framing rings.
  const ring = (yFrac: number, lw = 2.2) => {
    ctx.strokeStyle = cobaltDark
    ctx.lineWidth = (h / 256) * lw
    ctx.beginPath()
    ctx.moveTo(0, h * yFrac)
    ctx.lineTo(w, h * yFrac)
    ctx.stroke()
  }
  ring(0.11, 2.0)
  ring(0.135, 1.4)
  ring(0.245, 2.2)
  ring(0.265, 1.3)
  ring(0.755, 1.4)
  ring(0.778, 2.2)
  ring(0.925, 2.0)

  // Upper neck key-fret band (回纹).
  const fretCount = 24
  const fw = w / fretCount
  ctx.strokeStyle = cobaltMid
  ctx.lineWidth = (h / 256) * 1.4
  for (let i = 0; i < fretCount; i++) {
    const x0 = i * fw + fw * 0.14
    const y0 = h * 0.045
    const fh = h * 0.048
    ctx.strokeRect(x0, y0, fw * 0.72, fh)
  }

  // Ruyi cloud collar around upper shoulder (如意云肩纹).
  const collarCount = 12
  const cw = w / collarCount
  for (let i = 0; i < collarCount; i++) {
    const cx = (i + 0.5) * cw
    ctx.fillStyle = cobaltWash
    ctx.strokeStyle = cobaltDark
    ctx.lineWidth = (h / 256) * 1.6
    ctx.beginPath()
    ctx.moveTo(i * cw, h * 0.145)
    ctx.bezierCurveTo(
      i * cw + cw * 0.15,
      h * 0.235,
      cx - cw * 0.18,
      h * 0.24,
      cx,
      h * 0.21,
    )
    ctx.bezierCurveTo(
      cx + cw * 0.18,
      h * 0.24,
      (i + 1) * cw - cw * 0.15,
      h * 0.235,
      (i + 1) * cw,
      h * 0.145,
    )
    ctx.fill()
    ctx.stroke()

    ctx.fillStyle = cobaltMid
    ctx.beginPath()
    ctx.arc(cx, h * 0.18, cw * 0.11, 0, Math.PI * 2)
    ctx.fill()
  }

  // Main belly scrolling peony & vine tendrils (缠枝青花牡丹纹).
  const repeats = 4
  const rw = w / repeats
  for (let i = 0; i < repeats; i++) {
    const bx = i * rw
    const cx = bx + rw * 0.5
    const cy = h * (i % 2 === 0 ? 0.45 : 0.54)

    // Undulating vine stem connecting across repeats seamlessly.
    ctx.strokeStyle = cobaltDark
    ctx.lineWidth = (h / 256) * 2.1
    ctx.beginPath()
    ctx.moveTo(bx, h * 0.5)
    ctx.bezierCurveTo(bx + rw * 0.25, h * 0.34, bx + rw * 0.75, h * 0.68, bx + rw, h * 0.5)
    ctx.stroke()

    // Cobalt ink-wash leaves along the vine.
    for (const [lx, ly, ang] of [
      [0.2, 0.41, -0.45],
      [0.32, 0.58, 0.5],
      [0.72, 0.39, -0.55],
      [0.82, 0.61, 0.42],
    ]) {
      ctx.save()
      ctx.translate(bx + rw * lx, h * ly)
      ctx.rotate(ang)
      ctx.fillStyle = cobaltWash
      ctx.strokeStyle = cobaltDark
      ctx.lineWidth = (h / 256) * 1.3
      ctx.beginPath()
      ctx.ellipse(0, 0, rw * 0.11, h * 0.036, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }

    // Layered cobalt peony blossom.
    const pr = h * 0.095
    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2
      ctx.fillStyle = p % 2 ? cobaltMid : cobaltWash
      ctx.strokeStyle = cobaltDark
      ctx.lineWidth = (h / 256) * 1.25
      ctx.beginPath()
      ctx.ellipse(
        cx + Math.cos(a) * pr * 0.55,
        cy + Math.sin(a) * pr * 0.55,
        pr * 0.42,
        pr * 0.25,
        a,
        0,
        Math.PI * 2,
      )
      ctx.fill()
      ctx.stroke()
    }
    ctx.fillStyle = '#e6e3da'
    ctx.beginPath()
    ctx.arc(cx, cy, pr * 0.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = cobaltDark
    ctx.beginPath()
    ctx.arc(cx, cy, pr * 0.1, 0, Math.PI * 2)
    ctx.fill()
  }

  // Upright lotus petal lappets around the base (仰莲瓣纹).
  const petals = 14
  const pw = w / petals
  for (let i = 0; i < petals; i++) {
    const cx = (i + 0.5) * pw
    ctx.fillStyle = cobaltWash
    ctx.strokeStyle = cobaltDark
    ctx.lineWidth = (h / 256) * 1.6
    ctx.beginPath()
    ctx.moveTo(i * pw + pw * 0.08, h * 0.915)
    ctx.quadraticCurveTo(i * pw + pw * 0.08, h * 0.805, cx, h * 0.79)
    ctx.quadraticCurveTo((i + 1) * pw - pw * 0.08, h * 0.805, (i + 1) * pw - pw * 0.08, h * 0.915)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }

  // Subtle kiln speckle & glaze pooling.
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = 'rgba(30, 52, 90, 0.08)'
    ctx.fillRect(rand() * w, rand() * h, 1.5, 1.5)
  }

  const map = texture(ctx.canvas)
  map.wrapS = RepeatWrapping
  return map
}

// Longquan pale jade celadon planter glaze with understated ink-bamboo wash.
function createCeladonPlanterMap(detail: Detail) {
  const w = detail === 'ultra' ? 512 : 256
  const h = detail === 'ultra' ? 256 : 128
  const ctx = canvas(w, h)
  const rand = seeded(31415)

  const grad = ctx.createLinearGradient(0, 0, 0, h)
  grad.addColorStop(0, '#a9beb0')
  grad.addColorStop(0.18, '#95ac9d')
  grad.addColorStop(0.76, '#879f90')
  grad.addColorStop(1, '#6f8578')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  // Subtle celadon ice-crackle network.
  ctx.strokeStyle = 'rgba(54, 72, 62, 0.14)'
  ctx.lineWidth = 0.8
  for (let i = 0; i < 42; i++) {
    const x = rand() * w
    const y = rand() * h
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (rand() - 0.5) * 44, y + (rand() - 0.5) * 32)
    ctx.stroke()
  }

  // Ink-wash bamboo painting centred at u = 0.5 (front -Y of planter).
  const fx = w * 0.5
  ctx.strokeStyle = 'rgba(52, 74, 62, 0.44)'
  ctx.lineWidth = (h / 128) * 1.9
  ctx.beginPath()
  ctx.moveTo(fx - w * 0.04, h * 0.86)
  ctx.quadraticCurveTo(fx - w * 0.01, h * 0.54, fx + w * 0.02, h * 0.24)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(fx + w * 0.03, h * 0.88)
  ctx.quadraticCurveTo(fx + w * 0.05, h * 0.62, fx + w * 0.08, h * 0.34)
  ctx.stroke()

  ctx.fillStyle = 'rgba(48, 72, 58, 0.38)'
  const leaves: Array<[number, number, number]> = [
    [-0.02, 0.38, -0.5],
    [0.01, 0.32, 0.4],
    [0.04, 0.48, 0.55],
    [0.09, 0.42, 0.25],
    [-0.05, 0.52, -0.65],
    [0.06, 0.60, -0.35],
  ]
  for (const [dx, py, ang] of leaves) {
    ctx.save()
    ctx.translate(fx + w * dx, h * py)
    ctx.rotate(ang)
    ctx.beginPath()
    ctx.ellipse(0, 0, w * 0.028, h * 0.022, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Rim glaze highlight band.
  ctx.strokeStyle = 'rgba(220, 232, 222, 0.32)'
  ctx.lineWidth = (h / 128) * 2.5
  ctx.beginPath()
  ctx.moveTo(0, h * 0.08)
  ctx.lineTo(w, h * 0.08)
  ctx.stroke()

  const map = texture(ctx.canvas)
  map.wrapS = RepeatWrapping
  return map
}

// Soft contact shadow decal map (warm dark umber gradient, zero hard edges).
function createShadowMap(kind: 'chair' | 'cabinet' | 'round') {
  const s = 128
  const ctx = canvas(s, s)
  ctx.clearRect(0, 0, s, s)

  if (kind === 'round') {
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.05, s * 0.5, s * 0.5, s * 0.5)
    g.addColorStop(0, 'rgba(18, 9, 4, 0.68)')
    g.addColorStop(0.58, 'rgba(18, 9, 4, 0.36)')
    g.addColorStop(1, 'rgba(18, 9, 4, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, s)
  } else {
    // Broad soft ambient occlusion footprint beneath the piece.
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.08, s * 0.5, s * 0.5, s * 0.48)
    g.addColorStop(0, 'rgba(18, 9, 4, 0.46)')
    g.addColorStop(0.65, 'rgba(18, 9, 4, 0.24)')
    g.addColorStop(1, 'rgba(18, 9, 4, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, s, s)

    // Four crisp local foot-contact AO spots at the leg footprints.
    const spots =
      kind === 'chair'
        ? [
            [0.24, 0.25],
            [0.76, 0.25],
            [0.26, 0.76],
            [0.74, 0.76],
          ]
        : [
            [0.14, 0.24],
            [0.86, 0.24],
            [0.14, 0.76],
            [0.86, 0.76],
          ]
    for (const [fx, fy] of spots) {
      const r = kind === 'chair' ? s * 0.14 : s * 0.12
      const fg = ctx.createRadialGradient(s * fx, s * fy, 1, s * fx, s * fy, r)
      fg.addColorStop(0, 'rgba(12, 6, 3, 0.72)')
      fg.addColorStop(0.5, 'rgba(12, 6, 3, 0.28)')
      fg.addColorStop(1, 'rgba(12, 6, 3, 0)')
      ctx.fillStyle = fg
      ctx.beginPath()
      ctx.arc(s * fx, s * fy, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return texture(ctx.canvas)
}

// ---------------------------------------------------------------------------
// Ming-Style Hardwood Horseshoe-Back Armchair (明式硬木圈椅)
// Outer dims: W ≈ 0.53 m (X), D ≈ 0.48 m (Y), H ≈ 1.02 m (Z), Seat ≈ 0.46 m
// Facing -Y (backrest at +Y), bottom at Z = 0, centred horizontally at (0, 0).
// ---------------------------------------------------------------------------

function buildChairGeometries(detail: Detail) {
  const high = detail === 'ultra'
  const radSeg = high ? 14 : 10
  const boxSeg = high ? 2 : 1

  const wood = new GeometryBatch()
  const brass = new GeometryBatch()

  const addWoodRod = (
    p0: Vector3,
    p1: Vector3,
    r0: number,
    r1: number,
    aoOpts: AoOptions = {},
  ) => {
    const dir = new Vector3().subVectors(p1, p0)
    const len = dir.length()
    const mid = new Vector3().addVectors(p0, p1).multiplyScalar(0.5)
    const q = new Quaternion().setFromUnitVectors(UP_Z, dir.normalize())
    const m = new Matrix4().compose(mid, q, new Vector3(1, 1, 1))
    wood.add(orientCylinder(r1, r0, len, radSeg), m, aoOpts)
  }

  // 1. Front legs (slight Ming outward splay toward floor) + brass ferrules.
  for (const sx of [-1, 1]) {
    const bot = new Vector3(sx * 0.232, -0.212, 0.002)
    const top = new Vector3(sx * 0.218, -0.198, 0.415)
    addWoodRod(bot, top, 0.0165, 0.0152)

    // Brass foot ferrule resting flush on Z = 0.
    brass.add(
      orientCylinder(0.0172, 0.0174, 0.028, radSeg),
      xform(sx * 0.2315, -0.2115, 0.014),
      { aoFloor: 0.78, aoFloorHeight: 0.04 },
    )
    // Brass corner bracket just beneath front seat rail.
    brass.add(
      new RoundedBoxGeometry(0.024, 0.024, 0.032, 1, 0.003),
      xform(sx * 0.218, -0.198, 0.398),
      { aoFloor: 1 },
    )
  }

  // 2. Continuous back legs + upper stiles (一木连做) curving gently into crest rail.
  for (const sx of [-1, 1]) {
    const legCurve = new CatmullRomCurve3([
      new Vector3(sx * 0.218, 0.208, 0.002),
      new Vector3(sx * 0.212, 0.201, 0.22),
      new Vector3(sx * 0.206, 0.195, 0.44),
      new Vector3(sx * 0.207, 0.208, 0.71),
      new Vector3(sx * 0.202, 0.218, 0.962),
    ])
    wood.add(
      new TubeGeometry(legCurve, high ? 24 : 16, 0.0154, radSeg, false),
      undefined,
      { aoFloor: 0.7, aoFloorHeight: 0.15 },
    )
    // Brass foot ferrule at Z = 0.
    brass.add(
      orientCylinder(0.0166, 0.0169, 0.028, radSeg),
      xform(sx * 0.218, 0.208, 0.014),
      { aoFloor: 0.78, aoFloorHeight: 0.04 },
    )
  }

  // 3. Mitered Ming seat frame (攒框椅盘, top Z = 0.448, outer ~0.484 × 0.436).
  const seatZ = 0.428
  const seatH = 0.04
  // Front & back rails
  wood.add(
    new RoundedBoxGeometry(0.486, 0.046, seatH, boxSeg, 0.007),
    xform(0, -0.201, seatZ),
    { aoFloor: 1, aoUnder: 0.72 },
  )
  wood.add(
    new RoundedBoxGeometry(0.456, 0.044, seatH, boxSeg, 0.007),
    xform(0, 0.196, seatZ),
    { aoFloor: 1, aoUnder: 0.72 },
  )
  // Left & right slightly angled side rails
  for (const sx of [-1, 1]) {
    wood.add(
      new RoundedBoxGeometry(0.044, 0.412, seatH, boxSeg, 0.007),
      xform(sx * 0.214, -0.003, seatZ, 0, 0, sx * 0.036),
      { aoFloor: 1, aoUnder: 0.74 },
    )
  }
  // Recessed wooden seat sub-deck (prevents any light leak below the cushion).
  wood.add(
    new RoundedBoxGeometry(0.415, 0.37, 0.014, 1, 0.003),
    xform(0, -0.002, 0.424),
    { aoFloor: 1, aoMul: 0.68 },
  )

  // 4. Arched under-seat aprons (券口牙子) & corner spandrels.
  // Front arched apron with subtle dual-curve relief
  wood.add(
    new RoundedBoxGeometry(0.418, 0.018, 0.034, boxSeg, 0.005),
    xform(0, -0.198, 0.394),
    { aoFloor: 1, aoMul: 0.84 },
  )
  for (const sx of [-1, 1]) {
    // Front hanging spandrel ears (角牙)
    wood.add(
      new RoundedBoxGeometry(0.052, 0.016, 0.052, 1, 0.005),
      xform(sx * 0.188, -0.198, 0.368, 0, sx * 0.18, 0),
      { aoFloor: 1, aoMul: 0.8 },
    )
    // Side aprons
    wood.add(
      new RoundedBoxGeometry(0.018, 0.368, 0.032, boxSeg, 0.005),
      xform(sx * 0.211, -0.003, 0.395, 0, 0, sx * 0.036),
      { aoFloor: 1, aoMul: 0.82 },
    )
  }
  // Back apron
  wood.add(
    new RoundedBoxGeometry(0.398, 0.018, 0.028, 1, 0.004),
    xform(0, 0.196, 0.396),
    { aoFloor: 1, aoMul: 0.8 },
  )

  // 5. Classic rising step stretchers (步步高赶枨): front low, sides mid, back high.
  // Front footrest stretcher (Z = 0.098) + under-strip + subtle brass scuff bar.
  wood.add(
    new RoundedBoxGeometry(0.452, 0.022, 0.028, boxSeg, 0.006),
    xform(0, -0.208, 0.098),
    { aoFloor: 0.78, aoFloorHeight: 0.14 },
  )
  wood.add(
    new RoundedBoxGeometry(0.432, 0.012, 0.016, 1, 0.003),
    xform(0, -0.208, 0.078),
    { aoFloor: 0.74, aoFloorHeight: 0.12, aoMul: 0.85 },
  )
  brass.add(
    new RoundedBoxGeometry(0.34, 0.016, 0.004, 1, 0.0015),
    xform(0, -0.208, 0.1125),
    { aoFloor: 1 },
  )
  // Left & right mid stretchers (Z = 0.148)
  for (const sx of [-1, 1]) {
    wood.add(
      new RoundedBoxGeometry(0.02, 0.412, 0.024, boxSeg, 0.005),
      xform(sx * 0.221, -0.002, 0.148, 0, 0, sx * 0.032),
      { aoFloor: 0.82, aoFloorHeight: 0.16 },
    )
  }
  // Back high stretcher (Z = 0.192)
  wood.add(
    new RoundedBoxGeometry(0.422, 0.02, 0.024, boxSeg, 0.005),
    xform(0, 0.202, 0.192),
    { aoFloor: 0.86, aoFloorHeight: 0.18 },
  )

  // 6. Signature sweeping Ming horseshoe crest rail & armrests (圈背扶手).
  // Outer width spans X ∈ [-0.264, +0.264] (0.528 m), depth Y ∈ [-0.236, +0.240] (0.476 m),
  // top crest reaches Z = 1.020 m.
  const railPoints = [
    new Vector3(-0.249, -0.219, 0.728),
    new Vector3(-0.236, -0.172, 0.720),
    new Vector3(-0.246, -0.025, 0.729),
    new Vector3(-0.236, 0.128, 0.806),
    new Vector3(-0.201, 0.213, 0.955),
    new Vector3(-0.115, 0.227, 0.996),
    new Vector3(0.0, 0.228, 1.004),
    new Vector3(0.115, 0.227, 0.996),
    new Vector3(0.201, 0.213, 0.955),
    new Vector3(0.236, 0.128, 0.806),
    new Vector3(0.246, -0.025, 0.729),
    new Vector3(0.236, -0.172, 0.720),
    new Vector3(0.249, -0.219, 0.728),
  ]
  const railCurve = new CatmullRomCurve3(railPoints, false, 'centripetal', 0.45)
  const railSteps = high ? 64 : 40
  const railGeo = loftEllipticalSpine(
    railCurve,
    railSteps,
    high ? 14 : 10,
    (u) => {
      const center = Math.sin(u * Math.PI)
      // Broad, comfortable flattened oval at crest; slightly fuller rolled handgrips.
      const grip = Math.exp(-Math.pow(Math.min(u, 1 - u) / 0.06, 2))
      const rSide = 0.0142 + 0.0028 * center + 0.0024 * grip
      const rUp = 0.0132 + 0.0028 * center + 0.002 * grip
      return [rSide, rUp]
    },
    true,
  )
  wood.add(railGeo, undefined, { aoFloor: 1, aoUnder: 0.78, topLift: 0.07 })

  // Subtle antique brass scarf-joint accent bands at traditional 5-part rail joinery.
  for (const uPos of [0.22, 0.38, 0.62, 0.78]) {
    const p = railCurve.getPoint(uPos)
    const t = railCurve.getTangent(uPos).normalize()
    const q = new Quaternion().setFromUnitVectors(UP_Z, t)
    const m = new Matrix4().compose(p, q, new Vector3(1, 1, 1))
    brass.add(orientCylinder(0.0168, 0.0168, 0.011, radSeg), m, { aoFloor: 1 })
  }

  // 7. Goose-neck front arm posts (鹅脖) + curved side braces (联帮棍) + spandrels.
  for (const sx of [-1, 1]) {
    const gooseCurve = new CatmullRomCurve3([
      new Vector3(sx * 0.218, -0.196, 0.442),
      new Vector3(sx * 0.224, -0.205, 0.535),
      new Vector3(sx * 0.232, -0.188, 0.635),
      new Vector3(sx * 0.236, -0.172, 0.715),
    ])
    wood.add(
      new TubeGeometry(gooseCurve, high ? 18 : 12, 0.0132, radSeg, false),
      undefined,
      { aoFloor: 1, aoUnder: 0.8 },
    )

    // Delicate triangular-scroll front spandrel under the flared armrest grip.
    wood.add(
      new RoundedBoxGeometry(0.012, 0.044, 0.046, 1, 0.004),
      xform(sx * 0.24, -0.194, 0.692, -0.28, 0, sx * -0.18),
      { aoFloor: 1, aoMul: 0.84 },
    )

    // Slender S-curved side brace (联帮棍).
    const braceCurve = new CatmullRomCurve3([
      new Vector3(sx * 0.219, -0.024, 0.442),
      new Vector3(sx * 0.229, -0.026, 0.545),
      new Vector3(sx * 0.241, -0.025, 0.642),
      new Vector3(sx * 0.244, -0.025, 0.72),
    ])
    wood.add(
      new TubeGeometry(braceCurve, high ? 16 : 10, 0.0085, high ? 10 : 8, false),
      undefined,
      { aoFloor: 1, aoUnder: 0.82 },
    )
  }

  // 8. Ergonomic S-curved central back splat (三弯靠背板) with carved relief medallion.
  wood.add(createBackSplat(high ? 26 : 18), undefined, {
    aoFloor: 1,
    aoUnder: 0.84,
    topLift: 0.05,
  })
  // Small decorative side spandrels anchoring the splat base to the back seat rail.
  for (const sx of [-1, 1]) {
    wood.add(
      new RoundedBoxGeometry(0.036, 0.012, 0.038, 1, 0.003),
      xform(sx * 0.094, 0.193, 0.464, 0, sx * -0.22, 0),
      { aoFloor: 1, aoMul: 0.82 },
    )
  }

  // 9. Recessed silk brocade cushion (top surface crest Z ≈ 0.465 m).
  const cushion = new GeometryBatch()
  cushion.add(
    createCushionGeometry(
      0.408,
      0.382,
      0.362,
      0.034,
      high ? 20 : 12,
      high ? 18 : 12,
    ),
    xform(0, -0.002, 0.432),
    { aoFloor: 1, aoUnder: 0.88, topLift: 0.03 },
  )

  // 10. Ground contact shadow plane slightly above Z = 0 to avoid floor Z-fighting.
  const shadowGeo = new PlaneGeometry(0.62, 0.56)
  shadowGeo.translate(0, -0.002, 0.0012)

  return {
    woodGeo: wood.build(),
    brassGeo: brass.build(),
    cushionGeo: cushion.build(),
    shadowGeo,
  }
}

// ---------------------------------------------------------------------------
// Jiangnan Hardwood Tea Cabinet + Tabletop Curios (靠墙茶柜与柜上器玩)
// Cabinet: W = 1.12 m (X), D = 0.36 m (Y), H = 0.83 m (Z), Front faces -Y.
// Curios: Z = 0.83 m up to ~1.46 m (bamboo planter, tea set, books, meiping vase).
// ---------------------------------------------------------------------------

function buildCabinetGeometries(detail: Detail) {
  const high = detail === 'ultra'
  const radSeg = high ? 24 : 16
  const smallSeg = high ? 14 : 10
  const boxSeg = high ? 2 : 1

  const wood = new GeometryBatch()
  const carved = new GeometryBatch()
  const brass = new GeometryBatch()
  const clay = new GeometryBatch()
  const flora = new GeometryBatch()
  const books = new GeometryBatch()
  const cups = new GeometryBatch()
  const shadows = new GeometryBatch()

  // ---------------- Cabinet Structure (Z ∈ [0, 0.83]) ----------------

  // 1. Overhanging molded top slab (攒框冰盘沿面板: 1.12 × 0.36 × 0.036, top Z = 0.830).
  wood.add(
    new RoundedBoxGeometry(1.12, 0.36, 0.024, boxSeg, 0.006),
    xform(0, 0, 0.818),
    { aoFloor: 1, aoUnder: 0.74, topLift: 0.06 },
  )
  // Recessed sub-molding lip under top slab for crisp specular step.
  wood.add(
    new RoundedBoxGeometry(1.092, 0.338, 0.016, 1, 0.004),
    xform(0, 0, 0.801),
    { aoFloor: 1, aoMul: 0.86 },
  )

  // 2. Four corner legs (0.042 × 0.042, Z ∈ [0, 0.794]) + hoof feet + brass ferrules.
  const legXs = [-0.511, 0.511]
  const legYs = [-0.145, 0.145]
  for (const lx of legXs) {
    for (const ly of legYs) {
      wood.add(
        new RoundedBoxGeometry(0.042, 0.042, 0.792, boxSeg, 0.005),
        xform(lx, ly, 0.398),
        { aoFloor: 0.72, aoFloorHeight: 0.14 },
      )
      // Subtle Ming inward-flared hoof block at foot base.
      wood.add(
        new RoundedBoxGeometry(0.046, 0.046, 0.036, 1, 0.004),
        xform(lx * 0.996, ly * 0.99, 0.02),
        { aoFloor: 0.68, aoFloorHeight: 0.05 },
      )
      // Antique brass foot ferrule flush at Z = 0.
      brass.add(
        new RoundedBoxGeometry(0.048, 0.048, 0.028, 1, 0.003),
        xform(lx * 0.996, ly * 0.99, 0.014),
        { aoFloor: 0.78, aoFloorHeight: 0.04 },
      )
    }
  }

  // 3. Carcass core, framed side panels & rear panel (Z ∈ [0.125, 0.794]).
  // Main inner box slightly recessed so front/side frames cast authentic shadow.
  wood.add(
    new RoundedBoxGeometry(1.014, 0.312, 0.654, 1, 0.004),
    xform(0, 0.005, 0.464),
    { aoFloor: 0.85, aoFloorHeight: 0.18, aoMul: 0.78 },
  )
  // Left & right side mitered frame borders (visible from oblique opening camera).
  for (const sx of [-1, 1]) {
    const px = sx * 0.514
    wood.add(
      new RoundedBoxGeometry(0.018, 0.256, 0.034, 1, 0.004),
      xform(px, 0, 0.768),
      { aoFloor: 1, aoMul: 0.94 },
    )
    wood.add(
      new RoundedBoxGeometry(0.018, 0.256, 0.034, 1, 0.004),
      xform(px, 0, 0.632),
      { aoFloor: 1, aoMul: 0.92 },
    )
    wood.add(
      new RoundedBoxGeometry(0.018, 0.256, 0.034, 1, 0.004),
      xform(px, 0, 0.152),
      { aoFloor: 0.84, aoFloorHeight: 0.18 },
    )
  }

  // 4. Lower carved apron & stepped skirt (下裙板 / 洼膛肚牙条, Z ∈ [0.082, 0.152]).
  wood.add(
    new RoundedBoxGeometry(1.018, 0.024, 0.038, boxSeg, 0.005),
    xform(0, -0.154, 0.138),
    { aoFloor: 0.78, aoFloorHeight: 0.16, aoMul: 0.9 },
  )
  // Decorative stepped valance segments along front apron.
  wood.add(
    new RoundedBoxGeometry(0.88, 0.018, 0.028, 1, 0.005),
    xform(0, -0.153, 0.112),
    { aoFloor: 0.74, aoFloorHeight: 0.14, aoMul: 0.84 },
  )
  wood.add(
    new RoundedBoxGeometry(0.28, 0.018, 0.02, 1, 0.004),
    xform(0, -0.153, 0.096),
    { aoFloor: 0.7, aoFloorHeight: 0.12, aoMul: 0.8 },
  )
  // Front & side corner apron spandrels (角牙).
  for (const sx of [-1, 1]) {
    wood.add(
      new RoundedBoxGeometry(0.068, 0.018, 0.064, 1, 0.005),
      xform(sx * 0.462, -0.152, 0.104, 0, sx * 0.18, 0),
      { aoFloor: 0.72, aoFloorHeight: 0.14, aoMul: 0.82 },
    )
    wood.add(
      new RoundedBoxGeometry(0.02, 0.256, 0.034, 1, 0.004),
      xform(sx * 0.514, 0, 0.124),
      { aoFloor: 0.76, aoFloorHeight: 0.16, aoMul: 0.84 },
    )
  }

  // 5. Horizontal waist molding & upper 3-drawer tier (三抽屉, Z ∈ [0.642, 0.788]).
  wood.add(
    new RoundedBoxGeometry(1.046, 0.028, 0.024, boxSeg, 0.005),
    xform(0, -0.156, 0.632),
    { aoFloor: 1, topLift: 0.06 },
  )
  wood.add(
    new RoundedBoxGeometry(1.046, 0.024, 0.022, boxSeg, 0.004),
    xform(0, -0.155, 0.784),
    { aoFloor: 1, aoMul: 0.88 },
  )

  const drawerCenters = [-0.332, 0, 0.332]
  for (const dx of drawerCenters) {
    // Raised drawer outer frame borders around recessed drawer front.
    const dw = 0.304
    const dh = 0.118
    const dz = 0.708
    wood.add(
      new RoundedBoxGeometry(dw, 0.014, dh, 1, 0.003),
      xform(dx, -0.158, dz),
      { aoFloor: 1, aoMul: 0.88 },
    )
    // Top, bottom, left, right mitered drawer moldings.
    wood.add(
      new RoundedBoxGeometry(dw, 0.014, 0.014, 1, 0.003),
      xform(dx, -0.163, dz + dh * 0.5 - 0.007),
      { aoFloor: 1, topLift: 0.06 },
    )
    wood.add(
      new RoundedBoxGeometry(dw, 0.014, 0.014, 1, 0.003),
      xform(dx, -0.163, dz - dh * 0.5 + 0.007),
      { aoFloor: 1, aoUnder: 0.76 },
    )
    for (const sx of [-1, 1]) {
      wood.add(
        new RoundedBoxGeometry(0.014, 0.014, dh - 0.012, 1, 0.003),
        xform(dx + sx * (dw * 0.5 - 0.007), -0.163, dz),
        { aoFloor: 1 },
      )
    }

    // Antique brass cloud escutcheon plate & curved bail handle on each drawer.
    brass.add(
      new RoundedBoxGeometry(0.066, 0.005, 0.026, 1, 0.002),
      xform(dx, -0.167, dz + 0.004),
      { aoFloor: 1 },
    )
    // Bail handle (half-torus hanging down from twin brass posts).
    const bail = new TorusGeometry(0.019, 0.0034, 8, 16, Math.PI)
    bail.rotateZ(Math.PI)
    bail.rotateX(Math.PI * 0.32)
    brass.add(bail, xform(dx, -0.171, dz - 0.003), { aoFloor: 1 })
    for (const sx of [-1, 1]) {
      brass.add(
        orientCylinder(0.0038, 0.0038, 0.01, 8),
        xform(dx + sx * 0.019, -0.169, dz + 0.003, Math.PI / 2, 0, 0),
        { aoFloor: 1 },
      )
    }
  }
  // Vertical drawer dividers.
  for (const sx of [-1, 1]) {
    wood.add(
      new RoundedBoxGeometry(0.024, 0.022, 0.132, 1, 0.003),
      xform(sx * 0.166, -0.156, 0.708),
      { aoFloor: 1 },
    )
  }

  // 6. Lower four framed doors (四扇攒框雕花门, Z ∈ [0.156, 0.620]).
  const doorXs = [-0.366, -0.123, 0.123, 0.366]
  const doorW = 0.236
  const doorH = 0.452
  const doorZ = 0.388
  const stileW = 0.027

  for (const dx of doorXs) {
    // 4 mitered door frame stiles & rails creating deep real shadow recess.
    wood.add(
      new RoundedBoxGeometry(doorW, 0.018, stileW, boxSeg, 0.004),
      xform(dx, -0.161, doorZ + doorH * 0.5 - stileW * 0.5),
      { aoFloor: 1, topLift: 0.05 },
    )
    wood.add(
      new RoundedBoxGeometry(doorW, 0.018, stileW, boxSeg, 0.004),
      xform(dx, -0.161, doorZ - doorH * 0.5 + stileW * 0.5),
      { aoFloor: 0.86, aoFloorHeight: 0.22 },
    )
    for (const sx of [-1, 1]) {
      wood.add(
        new RoundedBoxGeometry(stileW, 0.018, doorH - stileW * 1.4, boxSeg, 0.004),
        xform(dx + sx * (doorW * 0.5 - stileW * 0.5), -0.161, doorZ),
        { aoFloor: 0.9, aoFloorHeight: 0.22 },
      )
    }

    // Recessed carved door panel facing -Y (dedicated relief-carved map + bump).
    const panelGeo = new PlaneGeometry(doorW - stileW * 1.85, doorH - stileW * 1.85)
    // PlaneGeometry faces +Z; rotate +PI/2 on X so normal faces -Y and +V points up +Z!
    panelGeo.rotateX(Math.PI / 2)
    carved.add(panelGeo, xform(dx, -0.156, doorZ), {
      aoFloor: 0.88,
      aoFloorHeight: 0.25,
    })
  }

  // 7. Signature circular antique brass central lockplate, pulls & strap hinges.
  // Central round brass lockplate (圆形面叶) split across the middle two doors.
  const disc = orientCylinder(0.054, 0.054, 0.004, high ? 28 : 20)
  disc.rotateX(Math.PI / 2)
  brass.add(disc, xform(0, -0.171, 0.405), { aoFloor: 1 })
  // Central lock clasp & vertical pin.
  brass.add(
    new RoundedBoxGeometry(0.014, 0.008, 0.046, 1, 0.002),
    xform(0, -0.174, 0.408),
    { aoFloor: 1 },
  )
  // Twin hanging teardrop pulls on the central lockplate.
  for (const sx of [-1, 1]) {
    const pull = orientCylinder(0.004, 0.0085, 0.032, 10)
    brass.add(pull, xform(sx * 0.025, -0.175, 0.386, 0.14, 0, 0), { aoFloor: 1 })
    brass.add(
      new SphereGeometry(0.0055, 8, 6),
      xform(sx * 0.025, -0.173, 0.404),
      { aoFloor: 1 },
    )
  }
  // Outer pair door pulls (matching smaller brass escutcheons & ring pulls).
  for (const sx of [-1, 1]) {
    const ox = sx * 0.264
    brass.add(
      new RoundedBoxGeometry(0.022, 0.005, 0.046, 1, 0.003),
      xform(ox, -0.171, 0.405),
      { aoFloor: 1 },
    )
    const ring = new TorusGeometry(0.013, 0.0028, 8, 16)
    ring.rotateX(Math.PI * 0.44)
    brass.add(ring, xform(ox, -0.175, 0.391), { aoFloor: 1 })
  }
  // 8 strap hinges along the outer door edges.
  for (const sx of [-1, 1]) {
    for (const hz of [0.238, 0.538]) {
      brass.add(
        new RoundedBoxGeometry(0.034, 0.005, 0.016, 1, 0.002),
        xform(sx * 0.478, -0.17, hz),
        { aoFloor: 1 },
      )
      brass.add(
        orientCylinder(0.004, 0.004, 0.024, 8),
        xform(sx * 0.486, -0.171, hz),
        { aoFloor: 1 },
      )
    }
  }

  // ---------------- Curio A: Celadon Bamboo Planter (Left, X = -0.348) ----------------
  // Base Z = 0.830, top bamboo leaves reach Z ≈ 1.455 m, staying clear of back wall (+Y ≤ 0.165).
  const potX = -0.348
  const potY = 0.004
  const topZ = 0.83

  // Low carved rosewood stand (Z ∈ [0.830, 0.864]).
  wood.add(
    new RoundedBoxGeometry(0.188, 0.188, 0.014, 1, 0.004),
    xform(potX, potY, topZ + 0.027),
    { aoFloor: 1, aoMul: 0.78 },
  )
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      wood.add(
        new RoundedBoxGeometry(0.02, 0.02, 0.028, 1, 0.003),
        xform(potX + sx * 0.076, potY + sy * 0.076, topZ + 0.014),
        { aoFloor: 1, aoMul: 0.72 },
      )
    }
  }
  // Celadon glazed planter (Z ∈ [0.862, 1.036], max R = 0.095).
  const planterProfile: Array<[number, number]> = [
    [0.001, 0.0],
    [0.064, 0.001],
    [0.066, 0.012],
    [0.082, 0.048],
    [0.094, 0.105],
    [0.096, 0.152],
    [0.101, 0.168],
    [0.098, 0.174],
    [0.086, 0.174],
    [0.083, 0.154],
    [0.078, 0.142],
    [0.001, 0.14],
  ]
  const planterGeo = orientLathe(planterProfile, radSeg)
  planterGeo.translate(potX, potY, topZ + 0.032)

  // Dark mossy soil mound & 3 smooth scholar's river pebbles.
  clay.add(
    new SphereGeometry(0.082, smallSeg, 8),
    xform(potX, potY, topZ + 0.178, 0, 0, 0, 1, 1, 0.22),
    { tint: '#383027', aoFloor: 1, aoMul: 0.84 },
  )
  for (const [px, py, sr] of [
    [-0.032, -0.026, 0.014],
    [0.034, -0.014, 0.012],
    [0.006, 0.032, 0.015],
  ]) {
    clay.add(
      new SphereGeometry(sr, 8, 6),
      xform(potX + px, potY + py, topZ + 0.194, 0.2, 0.3, 0.5, 1.25, 0.9, 0.65),
      { tint: '#635f57', aoFloor: 1 },
    )
  }

  // Graceful segmented Jiangnan bamboo culms + curved 3D leaf clusters (up to Z ≈ 1.455 m).
  const bambooRand = seeded(55123)
  const culms: Array<{
    dx: number
    dy: number
    leanX: number
    leanY: number
    height: number
    radius: number
  }> = [
    { dx: -0.02, dy: 0.004, leanX: -0.044, leanY: -0.022, height: 0.422, radius: 0.0062 },
    { dx: 0.018, dy: 0.01, leanX: 0.052, leanY: 0.012, height: 0.382, radius: 0.0056 },
    { dx: -0.004, dy: -0.022, leanX: -0.014, leanY: -0.044, height: 0.34, radius: 0.0052 },
    { dx: 0.032, dy: -0.012, leanX: 0.064, leanY: -0.028, height: 0.3, radius: 0.0048 },
    { dx: -0.032, dy: -0.014, leanX: -0.052, leanY: 0.008, height: 0.27, radius: 0.0045 },
  ]
  const culmBaseZ = topZ + 0.184
  const leafColors = ['#4d6b38', '#5b7a42', '#68874b', '#446032', '#759254']

  for (const [ci, c] of culms.entries()) {
    const p0 = new Vector3(potX + c.dx, potY + c.dy, culmBaseZ)
    const p1 = new Vector3(
      potX + c.dx + c.leanX * 0.38,
      potY + c.dy + c.leanY * 0.38,
      culmBaseZ + c.height * 0.52,
    )
    const p2 = new Vector3(
      potX + c.dx + c.leanX,
      potY + c.dy + c.leanY,
      culmBaseZ + c.height,
    )
    const stemCurve = new CatmullRomCurve3([p0, p1, p2])
    flora.add(
      new TubeGeometry(stemCurve, high ? 14 : 10, c.radius, high ? 8 : 6, false),
      undefined,
      { tint: ci % 2 ? '#6d8649' : '#5f773f', aoFloor: 1, aoUnder: 0.85 },
    )

    // Raised bamboo node rings & slender side twigs with leaf fans.
    const nodes = 4
    for (let n = 1; n <= nodes; n++) {
      const u = n / (nodes + 0.35)
      const np = stemCurve.getPoint(u)
      const nt = stemCurve.getTangent(u).normalize()
      const nq = new Quaternion().setFromUnitVectors(UP_Z, nt)
      flora.add(
        orientCylinder(c.radius * 1.24, c.radius * 1.24, 0.005, 8),
        new Matrix4().compose(np, nq, new Vector3(1, 1, 1)),
        { tint: '#849a5d', aoFloor: 1 },
      )

      if (n >= 2) {
        const twigCount = high ? 2 : n === nodes ? 2 : 1
        for (let tw = 0; tw < twigCount; tw++) {
          let yaw = (ci * 1.35 + n * 2.1 + tw * 2.6 + bambooRand() * 0.5) % (Math.PI * 2)
          // Bias twigs away from the back wall (+Y) so leaves never clip behind the cabinet.
          if (Math.sin(yaw) > 0.55) yaw = -yaw
          const twigLen = 0.032 + bambooRand() * 0.024
          const twigEnd = np.clone().add(
            new Vector3(
              Math.cos(yaw) * twigLen,
              Math.sin(yaw) * twigLen,
              0.022 + bambooRand() * 0.018,
            ),
          )
          twigEnd.x = Math.max(-0.475, twigEnd.x)
          twigEnd.y = Math.min(0.085, Math.max(-0.11, twigEnd.y))
          const twigDir = new Vector3().subVectors(twigEnd, np)
          const tq = new Quaternion().setFromUnitVectors(UP_Z, twigDir.clone().normalize())
          flora.add(
            orientCylinder(0.0014, 0.0022, twigDir.length(), 5),
            new Matrix4().compose(
              np.clone().addScaledVector(twigDir, 0.5),
              tq,
              new Vector3(1, 1, 1),
            ),
            { tint: '#5f773f', aoFloor: 1 },
          )

          // Fan of 3–4 slender arched bamboo leaves at twig tip.
          const leavesPerTwig = high ? 4 : 3
          for (let lf = 0; lf < leavesPerTwig; lf++) {
            let lYaw =
              yaw +
              (lf - (leavesPerTwig - 1) * 0.5) * 0.44 +
              (bambooRand() - 0.5) * 0.14
            if (Math.sin(lYaw) > 0.65 && twigEnd.y > 0.03) lYaw = -lYaw
            const lPitch = -0.18 - bambooRand() * 0.34
            const lRoll = (bambooRand() - 0.5) * 0.42
            const len = 0.064 + bambooRand() * 0.036
            const wid = 0.014 + bambooRand() * 0.005
            const arch = 0.014 + bambooRand() * 0.012
            const leafGeo = createBambooLeaf(len, wid, arch)
            // Keep tallest leaf cleanly under Z = 1.46 m.
            const clampZ = Math.min(twigEnd.z, 1.438)
            const lm = xform(twigEnd.x, twigEnd.y, clampZ, lRoll, lPitch, lYaw)
            flora.add(leafGeo, lm, {
              tint: leafColors[Math.floor(bambooRand() * leafColors.length)],
              aoFloor: 1,
              aoUnder: 0.84,
              topLift: 0.08,
            })
          }
        }
      }
    }
  }

  // ---------------- Curio B: Zisha Teapot & Celadon Cups on Tea Tray (Center-Left) ----------------
  const trayX = -0.045
  const trayY = -0.022
  const trayW = 0.285
  const trayD = 0.18

  // Dark rosewood tea tray (Z ∈ [0.830, 0.852]).
  wood.add(
    new RoundedBoxGeometry(trayW, trayD, 0.012, 1, 0.003),
    xform(trayX, trayY, topZ + 0.007),
    { aoFloor: 1, aoMul: 0.78 },
  )
  // Raised mitered tray rims.
  for (const sy of [-1, 1]) {
    wood.add(
      new RoundedBoxGeometry(trayW, 0.012, 0.02, 1, 0.003),
      xform(trayX, trayY + sy * (trayD * 0.5 - 0.006), topZ + 0.012),
      { aoFloor: 1, aoMul: 0.86 },
    )
  }
  for (const sx of [-1, 1]) {
    wood.add(
      new RoundedBoxGeometry(0.012, trayD - 0.012, 0.02, 1, 0.003),
      xform(trayX + sx * (trayW * 0.5 - 0.006), trayY, topZ + 0.012),
      { aoFloor: 1, aoMul: 0.86 },
    )
  }

  // Yixing Zisha clay teapot (宜兴紫砂壶) resting on tray at Z = 0.843.
  const potCenterX = trayX - 0.052
  const potCenterY = trayY + 0.006
  const trayDeckZ = topZ + 0.013
  const teapotProfile: Array<[number, number]> = [
    [0.001, 0.0],
    [0.036, 0.001],
    [0.044, 0.012],
    [0.055, 0.038],
    [0.054, 0.062],
    [0.042, 0.084],
    [0.031, 0.092],
    [0.033, 0.095],
    [0.029, 0.095],
    [0.028, 0.092],
    // Inset domed lid + round finial knob
    [0.025, 0.098],
    [0.014, 0.104],
    [0.005, 0.106],
    [0.009, 0.114],
    [0.007, 0.121],
    [0.001, 0.123],
  ]
  const zishaTone = '#84422c'
  clay.add(
    orientLathe(teapotProfile, radSeg),
    xform(potCenterX, potCenterY, trayDeckZ),
    { tint: zishaTone, aoFloor: 1, aoUnder: 0.78, topLift: 0.05 },
  )
  // S-curved teapot spout facing right-front.
  const spoutCurve = new CatmullRomCurve3([
    new Vector3(0.044, -0.012, 0.042),
    new Vector3(0.068, -0.018, 0.056),
    new Vector3(0.082, -0.022, 0.082),
    new Vector3(0.091, -0.025, 0.091),
  ])
  clay.add(
    loftEllipticalSpine(
      spoutCurve,
      high ? 14 : 10,
      smallSeg,
      (u) => [0.0115 - 0.0058 * u, 0.0115 - 0.0058 * u],
      true,
    ),
    xform(potCenterX, potCenterY, trayDeckZ),
    { tint: zishaTone, aoFloor: 1, aoUnder: 0.78 },
  )
  // Graceful C-curved ear handle opposite the spout.
  const handleCurve = new CatmullRomCurve3([
    new Vector3(-0.042, 0.011, 0.076),
    new Vector3(-0.078, 0.021, 0.078),
    new Vector3(-0.084, 0.022, 0.046),
    new Vector3(-0.066, 0.017, 0.025),
    new Vector3(-0.046, 0.012, 0.024),
  ])
  clay.add(
    new TubeGeometry(handleCurve, high ? 16 : 10, 0.0062, smallSeg, false),
    xform(potCenterX, potCenterY, trayDeckZ),
    { tint: zishaTone, aoFloor: 1, aoUnder: 0.78 },
  )

  // Two delicate pale celadon teacups (青瓷茶杯) with warm amber oolong tea inside.
  const cupProfile: Array<[number, number]> = [
    [0.001, 0.0],
    [0.015, 0.001],
    [0.017, 0.006],
    [0.024, 0.021],
    [0.027, 0.038],
    [0.0285, 0.042],
    [0.0255, 0.042],
    [0.022, 0.024],
    [0.013, 0.008],
    [0.001, 0.007],
  ]
  for (const [cx, cy] of [
    [trayX + 0.062, trayY - 0.034],
    [trayX + 0.084, trayY + 0.026],
  ]) {
    cups.add(
      orientLathe(cupProfile, high ? 20 : 14),
      xform(cx, cy, trayDeckZ),
      { tint: '#a6baac', aoFloor: 1, aoUnder: 0.82 },
    )
    // Glossy amber tea surface inside cup.
    flora.add(
      orientCylinder(0.0235, 0.0235, 0.002, 14),
      xform(cx, cy, trayDeckZ + 0.032),
      { tint: '#804c1e', aoFloor: 1 },
    )
  }

  // ---------------- Curio C: Thread-Bound Books & Silk Scroll (Center-Right) ----------------
  const bookX = 0.205
  const bookY = -0.024
  const bookSpecs = [
    { z: topZ, yaw: -0.09, cover: '#2c3d54' },
    { z: topZ + 0.017, yaw: 0.05, cover: '#394c44' },
    { z: topZ + 0.034, yaw: -0.03, cover: '#2a394e' },
  ]
  for (const b of bookSpecs) {
    // Aged xuan-paper page block slightly inset from covers.
    books.add(
      new RoundedBoxGeometry(0.158, 0.106, 0.013, 1, 0.002),
      xform(bookX, bookY, b.z + 0.0085, 0, 0, b.yaw),
      { tint: '#dfd4bc', aoFloor: 1, aoMul: 0.94 },
    )
    // Bottom & top indigo/slate cloth covers.
    books.add(
      new RoundedBoxGeometry(0.164, 0.112, 0.0026, 1, 0.001),
      xform(bookX, bookY, b.z + 0.0015, 0, 0, b.yaw),
      { tint: b.cover, aoFloor: 1, aoMul: 0.86 },
    )
    books.add(
      new RoundedBoxGeometry(0.164, 0.112, 0.0026, 1, 0.001),
      xform(bookX, bookY, b.z + 0.0155, 0, 0, b.yaw),
      { tint: b.cover, aoFloor: 1, topLift: 0.04 },
    )
    // Classic pale xuan-paper title slip (书签) on the top book.
    if (b === bookSpecs[2]) {
      books.add(
        new RoundedBoxGeometry(0.022, 0.072, 0.0014, 1, 0.0005),
        xform(bookX - 0.048, bookY + 0.006, b.z + 0.0172, 0, 0, b.yaw),
        { tint: '#ece4d0', aoFloor: 1 },
      )
    }
  }
  // Rolled silk painting scroll (手卷) resting diagonally atop the book stack.
  const scrollPos = new Vector3(bookX + 0.018, bookY + 0.012, topZ + 0.064)
  const scrollYaw = 0.34
  books.add(
    orientCylinder(0.013, 0.013, 0.175, smallSeg),
    xform(scrollPos.x, scrollPos.y, scrollPos.z, 0, Math.PI / 2, scrollYaw),
    { tint: '#aa926b', aoFloor: 1, aoUnder: 0.8 },
  )
  // Silk tie ribbon around middle of scroll.
  books.add(
    orientCylinder(0.0138, 0.0138, 0.014, smallSeg),
    xform(scrollPos.x, scrollPos.y, scrollPos.z, 0, Math.PI / 2, scrollYaw),
    { tint: '#543528', aoFloor: 1 },
  )
  // Antique brass/jade roller ends (轴头).
  for (const s of [-1, 1]) {
    const dx = Math.cos(scrollYaw) * s * 0.096
    const dy = Math.sin(scrollYaw) * s * 0.096
    brass.add(
      orientCylinder(0.0075, 0.0085, 0.022, smallSeg),
      xform(scrollPos.x + dx, scrollPos.y + dy, scrollPos.z, 0, Math.PI / 2, scrollYaw),
      { aoFloor: 1 },
    )
  }

  // ---------------- Curio D: Blue-and-White Meiping Vase on Stand (Right, X = +0.415) ----------------
  const vaseX = 0.415
  const vaseY = 0.018

  // Carved round 5-legged dark rosewood display stand (Z ∈ [0.830, 0.876]).
  const standR = 0.07
  wood.add(
    orientCylinder(standR, standR * 0.96, 0.014, radSeg),
    xform(vaseX, vaseY, topZ + 0.039),
    { aoFloor: 1, aoMul: 0.78 },
  )
  wood.add(
    new TorusGeometry(standR * 0.86, 0.0055, 8, radSeg),
    xform(vaseX, vaseY, topZ + 0.007),
    { aoFloor: 1, aoMul: 0.72 },
  )
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2
    wood.add(
      orientCylinder(0.008, 0.0065, 0.036, 8),
      xform(
        vaseX + Math.cos(a) * standR * 0.86,
        vaseY + Math.sin(a) * standR * 0.86,
        topZ + 0.02,
      ),
      { aoFloor: 1, aoMul: 0.74 },
    )
  }

  // Classical Ming Meiping silhouette (小口、短颈、丰肩、瘦底: H = 0.422 m, top Z = 1.298 m).
  const meipingProfile: Array<[number, number]> = [
    [0.001, 0.0],
    [0.049, 0.001],
    [0.052, 0.014],
    [0.050, 0.042],
    [0.058, 0.105],
    [0.074, 0.185],
    [0.091, 0.268],
    [0.094, 0.312],
    [0.084, 0.354],
    [0.056, 0.382],
    [0.027, 0.394],
    [0.025, 0.411],
    [0.031, 0.418],
    [0.029, 0.422],
    [0.021, 0.422],
    [0.019, 0.392],
    [0.001, 0.39],
  ]
  const meipingGeo = orientLathe(meipingProfile, high ? 32 : 22)
  meipingGeo.translate(vaseX, vaseY, topZ + 0.045)

  // ---------------- Floor & Tabletop Contact Shadows ----------------
  // Keep back edge flush with Y = +0.18 so a wall-mounted cabinet never casts shadow into the wall.
  const floorShadow = new PlaneGeometry(1.22, 0.4)
  floorShadow.translate(0, -0.02, 0.0012)

  // Tabletop soft contact decals resting at Z = 0.8312 under each curio.
  const addTableShadow = (x: number, y: number, w: number, d: number, yaw = 0) => {
    const p = new PlaneGeometry(w, d)
    shadows.add(p, xform(x, y, topZ + 0.0012, 0, 0, yaw), { aoFloor: 1 })
  }
  addTableShadow(potX, potY, 0.23, 0.23)
  addTableShadow(trayX, trayY, trayW + 0.04, trayD + 0.04)
  addTableShadow(bookX, bookY, 0.21, 0.16, -0.05)
  addTableShadow(vaseX, vaseY, 0.18, 0.18)

  return {
    woodGeo: wood.build(),
    carvedGeo: carved.build(),
    brassGeo: brass.build(),
    meipingGeo,
    planterGeo,
    cupsGeo: cups.build(),
    clayGeo: clay.build(),
    floraGeo: flora.build(),
    booksGeo: books.build(),
    floorShadowGeo: floorShadow,
    tableShadowGeo: shadows.build(),
  }
}

// ---------------------------------------------------------------------------
// Public Factory
// ---------------------------------------------------------------------------

export function teaFurniture(detail: Detail): TeaFurniture {
  const high = detail === 'ultra'

  // Track all GPU resources for guaranteed, idempotent disposal.
  const geometries: BufferGeometry[] = []
  const materials: Material[] = []
  const textures: Texture[] = []
  const trackGeo = <T extends BufferGeometry>(g: T) => (geometries.push(g), g)
  const trackMat = <T extends Material>(m: T) => (materials.push(m), m)
  const trackTex = <T extends Texture>(t: T) => (textures.push(t), t)

  // Procedural canvas textures.
  const rosewoodTex = createRosewoodMaps(detail)
  trackTex(rosewoodTex.map)
  trackTex(rosewoodTex.bump)

  const carvedTex = createCarvedPanelMaps(detail)
  trackTex(carvedTex.map)
  trackTex(carvedTex.bump)

  const brocadeTex = createBrocadeMaps(detail)
  trackTex(brocadeTex.map)
  trackTex(brocadeTex.bump)

  const meipingTex = trackTex(createMeipingMap(detail))
  const planterTex = trackTex(createCeladonPlanterMap(detail))
  const chairShadowTex = trackTex(createShadowMap('chair'))
  const cabShadowTex = trackTex(createShadowMap('cabinet'))
  const roundShadowTex = trackTex(createShadowMap('round'))

  // Shared physically-based materials tuned for ACES Filmic & warm tea-room light.
  const rosewoodMat = trackMat(
    new MeshStandardMaterial({
      map: rosewoodTex.map,
      bumpMap: high ? rosewoodTex.bump : null,
      bumpScale: 0.0025,
      color: '#cfa88e',
      roughness: 0.38,
      metalness: 0.04,
      vertexColors: true,
    }),
  )

  const carvedWoodMat = trackMat(
    new MeshStandardMaterial({
      map: carvedTex.map,
      bumpMap: carvedTex.bump,
      bumpScale: high ? 0.009 : 0.006,
      color: '#d2ae95',
      roughness: 0.44,
      metalness: 0.03,
      vertexColors: true,
    }),
  )

  const brocadeMat = trackMat(
    new MeshStandardMaterial({
      map: brocadeTex.map,
      bumpMap: high ? brocadeTex.bump : null,
      bumpScale: 0.003,
      color: '#e8e6dc',
      roughness: 0.84,
      metalness: 0.02,
      vertexColors: true,
    }),
  )

  const brassMat = trackMat(
    new MeshStandardMaterial({
      color: '#cca056',
      roughness: 0.3,
      metalness: 0.84,
      vertexColors: true,
    }),
  )

  const meipingMat = trackMat(
    new MeshStandardMaterial({
      map: meipingTex,
      color: '#f5f4ef',
      roughness: 0.16,
      metalness: 0.04,
    }),
  )

  const planterMat = trackMat(
    new MeshStandardMaterial({
      map: planterTex,
      color: '#eef2ee',
      roughness: 0.22,
      metalness: 0.03,
    }),
  )

  const celadonCupMat = trackMat(
    new MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.18,
      metalness: 0.04,
      vertexColors: true,
    }),
  )

  const clayMat = trackMat(
    new MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.68,
      metalness: 0.02,
      vertexColors: true,
    }),
  )

  const floraMat = trackMat(
    new MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.56,
      metalness: 0.02,
      side: DoubleSide,
      vertexColors: true,
    }),
  )

  const booksMat = trackMat(
    new MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.82,
      metalness: 0.01,
      vertexColors: true,
    }),
  )

  const makeShadowMat = (map: Texture, opacity: number) =>
    trackMat(
      new MeshBasicMaterial({
        map,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    )

  const chairShadowMat = makeShadowMat(chairShadowTex, 0.85)
  const cabShadowMat = makeShadowMat(cabShadowTex, 0.88)
  const tableShadowMat = makeShadowMat(roundShadowTex, 0.55)

  const solidMesh = (geo: BufferGeometry, mat: Material, name: string) => {
    const m = new Mesh(geo, mat)
    m.name = name
    m.castShadow = true
    m.receiveShadow = true
    return m
  }

  const shadowMesh = (geo: BufferGeometry, mat: Material, name: string) => {
    const m = new Mesh(geo, mat)
    m.name = name
    m.castShadow = false
    m.receiveShadow = false
    return m
  }

  // Build shared chair geometries once and instantiate 4 independent root Groups.
  const chairParts = buildChairGeometries(detail)
  trackGeo(chairParts.woodGeo)
  trackGeo(chairParts.brassGeo)
  trackGeo(chairParts.cushionGeo)
  trackGeo(chairParts.shadowGeo)

  const chairs = Array.from({ length: 4 }, (_, index) => {
    const root = new Group()
    root.name = `tea-chair-${index}`
    root.add(
      solidMesh(chairParts.woodGeo, rosewoodMat, 'chair-frame'),
      solidMesh(chairParts.cushionGeo, brocadeMat, 'chair-cushion'),
      solidMesh(chairParts.brassGeo, brassMat, 'chair-brass'),
      shadowMesh(chairParts.shadowGeo, chairShadowMat, 'chair-shadow'),
    )
    return root
  })

  // Build cabinet & curios root Group.
  const cabParts = buildCabinetGeometries(detail)
  trackGeo(cabParts.woodGeo)
  trackGeo(cabParts.carvedGeo)
  trackGeo(cabParts.brassGeo)
  trackGeo(cabParts.meipingGeo)
  trackGeo(cabParts.planterGeo)
  trackGeo(cabParts.cupsGeo)
  trackGeo(cabParts.clayGeo)
  trackGeo(cabParts.floraGeo)
  trackGeo(cabParts.booksGeo)
  trackGeo(cabParts.floorShadowGeo)
  trackGeo(cabParts.tableShadowGeo)

  const cabinet = new Group()
  cabinet.name = 'tea-cabinet'
  cabinet.add(
    solidMesh(cabParts.woodGeo, rosewoodMat, 'cabinet-wood'),
    solidMesh(cabParts.carvedGeo, carvedWoodMat, 'cabinet-carved-panels'),
    solidMesh(cabParts.brassGeo, brassMat, 'cabinet-brass'),
    solidMesh(cabParts.meipingGeo, meipingMat, 'curio-meiping'),
    solidMesh(cabParts.planterGeo, planterMat, 'curio-planter'),
    solidMesh(cabParts.cupsGeo, celadonCupMat, 'curio-cups'),
    solidMesh(cabParts.clayGeo, clayMat, 'curio-teapot'),
    solidMesh(cabParts.floraGeo, floraMat, 'curio-bamboo'),
    solidMesh(cabParts.booksGeo, booksMat, 'curio-books'),
    shadowMesh(cabParts.floorShadowGeo, cabShadowMat, 'cabinet-floor-shadow'),
    shadowMesh(cabParts.tableShadowGeo, tableShadowMat, 'cabinet-curio-shadows'),
  )

  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    for (const c of chairs) c.removeFromParent()
    cabinet.removeFromParent()
    for (const g of geometries) g.dispose()
    for (const m of materials) m.dispose()
    for (const t of textures) t.dispose()
  }

  return { chairs, cabinet, dispose }
}
