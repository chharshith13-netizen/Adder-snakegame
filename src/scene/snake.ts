import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from "three";
import { GRID, STEPS, toWorld, type Cell, type Dir } from "../game/grid";
import type { Shards } from "./shards";
import { SEA } from "./terrain";
import { TAU, clamp01, damp, easeOutBack, facets, lerp, noise, smooth, type Triangle } from "./util";

export interface Pose {
  trail: readonly Cell[];
  length: number;
  /** The last step added a cell, so the tail is standing still. */
  grew: boolean;
  /** 0 as the head leaves a cell, 1 when it reaches trail[0]. */
  progress: number;
  /** Total cells travelled. The body's sway is fixed to the ground by this. */
  travelled: number;
  /** 0 hidden, 1 fully out. */
  reveal: number;
}

const SIDES = 6;
const RING_GAP = 1 / 3;
const MAX_RINGS = Math.ceil((GRID * GRID + 2) / RING_GAP) + 2;
const VERTS_PER_BAND = SIDES * 2 * 3;

const HALF_WIDTH = 0.38;
const HEIGHT = 0.56;
const TAIL_TIP = 0.42;
const SWAY = 0.075;
const SWAY_LENGTH = 2.6;

/** How far past the last cell the snake goes before it tips over the edge. */
const LEDGE = 1.3;
const DROP = 14;

/**
 * The body is a six-sided tube whose rings are twisted half a side each, which
 * turns its skin into triangles. The pairs that meet along the spine are painted
 * as the diamond markings an adder has.
 */
export class SnakeMesh {
  readonly group = new Group();
  readonly eye = new MeshLambertMaterial({ flatShading: true });
  readonly tongue = new MeshLambertMaterial({ flatShading: true, side: DoubleSide });
  /** Called once when a falling snake reaches the water. */
  onSplash: ((x: number, z: number) => void) | null = null;

  private readonly body: Mesh;
  private readonly head = new Group();
  private readonly face: Mesh;
  private readonly eyes: Mesh[];
  private readonly fork: Mesh;
  private readonly position: BufferAttribute;
  private readonly color: BufferAttribute;
  private readonly faceColor: BufferAttribute;
  /** Which triangles of the head carry the marking colour. */
  private readonly marked: boolean[];

  private readonly path: Vector3[] = [];
  private readonly along: number[] = [];
  private points = 0;
  /** Where trail[0] sits in the path. Nonzero only while falling. */
  private lead = 0;
  private cursor = 0;

  private readonly rings = new Float32Array((MAX_RINGS + 1) * SIDES * 3);
  private readonly spine: Vector3[] = [];
  private readonly at = new Vector3();
  private readonly forward = new Vector3(1, 0, 0);
  private readonly side = new Vector3();
  private readonly up = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly basis = new Matrix4();
  private readonly facing = new Quaternion();

  private bulges: number[] = [];
  private gulp = 0;
  private clock = 0;
  private fall: { dir: Dir; distance: number; speed: number; wet: boolean } | null = null;
  /** Cells of body already shattered, counted from the head. */
  private broken = -1;
  private snap = true;

  constructor(private readonly shards: Shards) {
    const skin = new MeshLambertMaterial({ vertexColors: true, flatShading: true });

    const geometry = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(MAX_RINGS * VERTS_PER_BAND * 3), 3);
    this.color = new BufferAttribute(new Float32Array(MAX_RINGS * VERTS_PER_BAND * 3), 3);
    this.position.setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", this.position);
    geometry.setAttribute("color", this.color);
    geometry.setDrawRange(0, 0);
    this.body = new Mesh(geometry, skin);

    const { geometry: headGeometry, marked } = headShape();
    this.faceColor = new BufferAttribute(new Float32Array(headGeometry.getAttribute("position").count * 3), 3);
    headGeometry.setAttribute("color", this.faceColor);
    this.face = new Mesh(headGeometry, skin);
    this.marked = marked;

    this.eyes = [-1, 1].map((s) => {
      const eye = new Mesh(new OctahedronGeometry(0.13, 0), this.eye);
      eye.position.set(s * 0.265, 0.42, 0.2);
      return eye;
    });

    const fork = new BufferGeometry();
    fork.setAttribute(
      "position",
      new BufferAttribute(
        new Float32Array([
          ...[-0.035, 0, 0, 0.035, 0, 0, 0, 0, 0.3],
          ...[0, 0, 0.18, -0.11, 0, 0.46, -0.02, 0, 0.3],
          ...[0, 0, 0.18, 0.02, 0, 0.3, 0.11, 0, 0.46],
        ]),
        3,
      ),
    );
    this.fork = new Mesh(fork, this.tongue);
    this.fork.position.set(0, 0.14, 0.56);

    this.head.add(this.face, ...this.eyes, this.fork);
    this.group.add(this.body, this.head);
    for (const mesh of [this.body, this.face]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
    this.body.frustumCulled = false;
  }

  paint(base: Color, mark: Color) {
    const fill = (out: BufferAttribute, triangle: number, color: Color, tint: number) => {
      for (let v = 0; v < 3; v++) out.setXYZ(triangle * 3 + v, color.r * tint, color.g * tint, color.b * tint);
    };
    let n = 0;
    for (let k = 0; k < MAX_RINGS; k++) {
      for (let j = 0; j < SIDES; j++) {
        const pointing = k % 2 === 0 && j === 0;
        const trailing = k % 2 === 1 && j === SIDES - 1;
        fill(this.color, n++, pointing ? mark : base, 1 + (noise(k, j, 1) - 0.5) * 0.24);
        fill(this.color, n++, trailing ? mark : base, 1 + (noise(k, j, 2) - 0.5) * 0.24);
      }
    }
    this.marked.forEach((marked, i) => fill(this.faceColor, i, marked ? mark : base, 1 + (noise(i, 8) - 0.5) * 0.16));
    this.color.needsUpdate = true;
    this.faceColor.needsUpdate = true;
  }

  /** Forget everything about the last snake. */
  reset() {
    this.bulges = [];
    this.gulp = 0;
    this.fall = null;
    this.broken = -1;
    this.snap = true;
  }

  /** Send a bulge down the body, as something has just been swallowed. */
  swallow() {
    this.bulges.push(0);
    this.gulp = 1;
  }

  slip(dir: Dir, speed: number) {
    this.fall = { dir, distance: 0, speed, wet: false };
  }

  /** Break into facets from the head backwards. */
  shatter(color: Color) {
    this.broken = 0;
    this.shards.burst(this.head.position, color, { count: 18, speed: 4.6, up: 5, size: 0.17, life: 1.3 });
  }

  /** A shattered or fallen snake has nothing left to put away. */
  get intact() {
    return !this.fall && this.broken < 0;
  }

  update(dt: number, pose: Pose, colors: { base: Color; mark: Color }) {
    this.clock += dt;
    if (this.fall) {
      this.fall.speed += 20 * dt;
      this.fall.distance += this.fall.speed * dt;
    }
    this.lay(pose);

    const headAt = this.fall ? this.along[this.lead] - this.fall.distance : 1 - pose.progress;
    const full = (pose.grew ? pose.length - 2 + pose.progress : pose.length - 1) + TAIL_TIP;
    const length = full * pose.reveal;
    const girth = easeOutBack(clamp01(pose.reveal * 2.2));
    this.group.visible = pose.reveal > 0.01;
    if (!this.group.visible) return;

    this.bulges = this.bulges.map((b) => b + dt * 11).filter((b) => b < full);

    this.cursor = 0;
    const rings = Math.min(MAX_RINGS - 1, Math.floor(length / RING_GAP) + 1);
    const taper = Math.min(3.2, full * 0.7);
    for (let k = 0; k <= rings; k++) {
      const s = k === rings ? length : k * RING_GAP;
      this.sample(headAt + s, headAt);
      const sway = SWAY * Math.sin(((pose.travelled - s) * TAU) / SWAY_LENGTH) * smooth(s / 1.6 + 0.25);
      this.at.addScaledVector(this.side, sway);

      if (k === 0) this.placeHead(dt, girth);

      let thick = lerp(0.74, 1, smooth(s / 1.1)) * girth;
      const toTip = length - s;
      if (toTip < taper) thick *= lerp(0.06, 1, (toTip / taper) ** 0.75);
      for (const b of this.bulges) thick *= 1 + 0.42 * Math.exp(-(((s - b) / 0.42) ** 2));
      this.ring(k, thick);
      (this.spine[k] ??= new Vector3()).copy(this.at).addScaledVector(this.up, HEIGHT * 0.5 * thick);
    }

    this.skin(rings);
    this.crumble(dt, rings, colors);
  }

  /** Lay out the points the body follows, newest first. */
  private lay(pose: Pose) {
    let n = 0;
    const add = (x: number, y: number, z: number) => {
      const p = (this.path[n] ??= new Vector3());
      p.set(x, y, z);
      this.along[n] = n ? this.along[n - 1] + p.distanceTo(this.path[n - 1]) : 0;
      n++;
    };
    if (this.fall) {
      const step = STEPS[this.fall.dir];
      const x = toWorld(pose.trail[0].x) + step.x * LEDGE;
      const z = toWorld(pose.trail[0].y) + step.y * LEDGE;
      add(x, -DROP, z);
      add(x, 0, z);
    }
    this.lead = n;
    for (const cell of pose.trail) add(toWorld(cell.x), 0, toWorld(cell.y));
    this.points = n;
  }

  /** How much of a corner is rounded off. Sharp under the head, relaxing behind it. */
  private bend(i: number, headAt: number) {
    if (i <= 0 || i >= this.points - 1) return 0;
    const { along } = this;
    const r = Math.min(0.5, (along[i] - along[i - 1]) / 2, (along[i + 1] - along[i]) / 2);
    return i >= this.lead ? Math.min(r, Math.max(0, along[i] - headAt)) : r;
  }

  /** Find position and orientation at a distance along the path. */
  private sample(distance: number, headAt: number) {
    const { path, along, a, b, at, forward, side, up } = this;
    const d = Math.min(Math.max(distance, 0), along[this.points - 1]);
    while (this.cursor < this.points - 2 && d > along[this.cursor + 1]) this.cursor++;
    const i = this.cursor;

    let corner = -1;
    let r = this.bend(i, headAt);
    if (r > 0.001 && d - along[i] < r) corner = i;
    else {
      r = this.bend(i + 1, headAt);
      if (r > 0.001 && along[i + 1] - d < r) corner = i + 1;
    }

    if (corner < 0) {
      at.lerpVectors(path[i], path[i + 1], (d - along[i]) / Math.max(1e-6, along[i + 1] - along[i]));
      forward.subVectors(path[i], path[i + 1]);
    } else {
      // Quadratic curve from the edge before the corner to the edge after it.
      const v = path[corner];
      a.subVectors(path[corner - 1], v).setLength(r).add(v);
      b.subVectors(path[corner + 1], v).setLength(r).add(v);
      const t = (d - along[corner] + r) / (2 * r);
      at.set(0, 0, 0)
        .addScaledVector(a, (1 - t) ** 2)
        .addScaledVector(v, 2 * t * (1 - t))
        .addScaledVector(b, t * t);
      forward.set(0, 0, 0)
        .addScaledVector(a, 1 - t)
        .addScaledVector(v, 2 * t - 1)
        .addScaledVector(b, -t);
    }
    forward.normalize();
    // Going straight down there is no sideways to find, so keep the last one.
    if (Math.hypot(forward.x, forward.z) > 0.01) side.set(forward.z, 0, -forward.x).normalize();
    else if (this.fall) {
      const step = STEPS[this.fall.dir];
      side.set(step.y, 0, -step.x);
    }
    up.crossVectors(forward, side);
  }

  private placeHead(dt: number, girth: number) {
    this.head.position.copy(this.at);
    this.basis.makeBasis(this.side, this.up, this.forward);
    this.facing.setFromRotationMatrix(this.basis);
    if (this.snap) this.head.quaternion.copy(this.facing);
    else this.head.quaternion.slerp(this.facing, damp(26, dt));
    this.snap = false;

    this.gulp = Math.max(0, this.gulp - dt * 5);
    const chomp = Math.sin(this.gulp * Math.PI) * 0.24;
    this.head.scale.set(girth * (1 + chomp), girth * (1 + chomp * 0.6), girth * (1 - chomp * 0.35));
    this.head.visible = this.broken < 0;

    // Tongue and eyes keep a waiting snake alive.
    const flick = (this.clock % 2.3) / 0.34;
    const out = flick < 1 ? Math.sin(flick * Math.PI) : 0;
    this.fork.visible = out > 0.02;
    this.fork.scale.set(1, 1, Math.max(0.01, out));
    const blink = this.clock % 3.7 < 0.12 ? 0.15 : 1;
    for (const eye of this.eyes) eye.scale.y = blink;

    if (this.fall && !this.fall.wet && this.at.y < SEA) {
      this.fall.wet = true;
      this.onSplash?.(this.at.x, this.at.z);
    }
  }

  private ring(k: number, thick: number) {
    const { rings, at, side, up } = this;
    const w = HALF_WIDTH * thick;
    const h = HEIGHT * thick;
    for (let j = 0; j < SIDES; j++) {
      const angle = ((j + (k % 2) * 0.5) * TAU) / SIDES;
      const across = Math.sin(angle) * w;
      const lift = (1 + Math.cos(angle)) * 0.5 * h + 0.01;
      const o = (k * SIDES + j) * 3;
      rings[o] = at.x + side.x * across + up.x * lift;
      rings[o + 1] = at.y + side.y * across + up.y * lift;
      rings[o + 2] = at.z + side.z * across + up.z * lift;
    }
  }

  /** Stitch neighbouring rings together. */
  private skin(rings: number) {
    const out = this.position.array as Float32Array;
    const src = this.rings;
    let n = 0;
    const put = (k: number, j: number) => {
      const o = (k * SIDES + (j % SIDES)) * 3;
      out[n++] = src[o];
      out[n++] = src[o + 1];
      out[n++] = src[o + 2];
    };
    for (let k = 0; k < rings; k++) {
      for (let j = 0; j < SIDES; j++) {
        if (k % 2 === 0) {
          put(k, j), put(k + 1, j), put(k + 1, j + SIDES - 1);
          put(k, j), put(k, j + 1), put(k + 1, j);
        } else {
          put(k, j), put(k + 1, j + 1), put(k + 1, j);
          put(k, j), put(k, j + 1), put(k + 1, j + 1);
        }
      }
    }
    this.position.clearUpdateRanges();
    this.position.addUpdateRange(0, n);
    this.position.needsUpdate = true;
    this.body.geometry.setDrawRange(0, n / 3);
  }

  private crumble(dt: number, rings: number, colors: { base: Color; mark: Color }) {
    if (this.broken < 0) return;
    const before = Math.floor(this.broken / RING_GAP);
    this.broken += dt * Math.max(16, rings * RING_GAP * 1.8);
    const after = Math.min(rings, Math.floor(this.broken / RING_GAP));
    for (let k = before; k < after; k++) {
      this.shards.burst(this.spine[k], k % 4 === 0 ? colors.mark : colors.base, {
        count: 2,
        speed: 2.6,
        up: 3.6,
        size: 0.16,
        life: 1.2,
      });
    }
    const first = after * VERTS_PER_BAND;
    this.body.geometry.setDrawRange(first, Math.max(0, rings * VERTS_PER_BAND - first));
  }
}

/** A flat, wide-jawed viper head pointing along +z, with a mark on its brow. */
function headShape(): { geometry: BufferGeometry; marked: boolean[] } {
  const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const crown = v(0, 0.59, -0.14);
  const half = (s: 1 | -1) => ({
    nose: v(0.13 * s, 0.23, 0.63),
    chin: v(0.12 * s, 0.05, 0.58),
    brow: v(0.23 * s, 0.51, 0.13),
    cheek: v(0.5 * s, 0.21, -0.03),
    jaw: v(0.4 * s, 0.04, 0),
    nape: v(0.27 * s, 0.42, -0.48),
    neck: v(0.25 * s, 0.04, -0.48),
  });
  const l = half(-1);
  const r = half(1);
  const sides = [l, r].flatMap((h): Triangle[] => [
    [h.brow, crown, h.nape],
    [h.brow, h.nape, h.cheek],
    [h.nose, h.brow, h.cheek],
    [h.nose, h.cheek, h.jaw],
    [h.nose, h.jaw, h.chin],
    [h.cheek, h.nape, h.neck],
    [h.cheek, h.neck, h.jaw],
  ]);
  const triangles: Triangle[] = [
    [l.brow, r.brow, crown],
    [l.nose, r.nose, r.brow],
    [l.nose, r.brow, l.brow],
    [crown, l.nape, r.nape],
    [l.nape, r.nape, r.neck],
    [l.nape, r.neck, l.neck],
    [l.nose, l.chin, r.chin],
    [l.nose, r.chin, r.nose],
    ...sides,
  ];
  return {
    geometry: facets(triangles, v(0, 0.25, 0)),
    marked: triangles.map((_, i) => i === 0),
  };
}
