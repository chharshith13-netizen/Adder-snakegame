import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Vector3,
} from "three";
import { GRID, toWorld } from "../game/grid";
import { facets, noise, roughen, smooth, type Triangle } from "./util";

/** Height of the water. The board's surface is at 0. */
export const SEA = -1.7;
const EDGE = GRID / 2;

interface Ripple {
  x: number;
  z: number;
  height: number;
  age: number;
}

/** Cells per second that ripples and colour changes travel across the board. */
const RIPPLE_SPEED = 15;
const RIPPLE_WIDTH = 3;

/** The playing surface: 225 folded tiles that can change colour and ripple. */
export class Board {
  readonly mesh: Mesh;
  private readonly position: BufferAttribute;
  private readonly color: BufferAttribute;
  private readonly relief = new Float32Array((GRID + 1) ** 2);
  private readonly lift = new Float32Array((GRID + 1) ** 2);
  /** Current and starting colour of every tile, so a sweep can be interrupted. */
  private readonly now = new Float32Array(GRID * GRID * 3);
  private readonly from = new Float32Array(GRID * GRID * 3);
  private readonly to = [new Color(), new Color()];
  private sweep: { x: number; z: number; age: number } | null = null;
  private ripples: Ripple[] = [];

  constructor() {
    for (let j = 1; j < GRID; j++) {
      for (let i = 1; i < GRID; i++) {
        this.relief[j * (GRID + 1) + i] = (noise(i, j, 3) - 0.5) * 0.07;
      }
    }
    const geometry = new BufferGeometry();
    this.position = new BufferAttribute(new Float32Array(GRID * GRID * 18), 3);
    this.color = new BufferAttribute(new Float32Array(GRID * GRID * 18), 3);
    this.position.setUsage(DynamicDrawUsage);
    this.color.setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", this.position);
    geometry.setAttribute("color", this.color);
    this.mesh = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.shape();
  }

  /** Change colour, instantly or spreading outwards from a point. */
  recolor(a: Color, b: Color, from: { x: number; z: number } | null) {
    this.to[0].copy(a);
    this.to[1].copy(b);
    if (from) {
      this.from.set(this.now);
      this.sweep = { x: from.x, z: from.z, age: 0 };
    } else {
      this.sweep = null;
      this.tint(() => 1);
      this.from.set(this.now);
    }
  }

  ripple(x: number, z: number, height: number) {
    this.ripples.push({ x, z, height, age: 0 });
  }

  update(dt: number) {
    if (this.sweep) {
      const { x, z } = this.sweep;
      const front = (this.sweep.age += dt) * RIPPLE_SPEED;
      this.tint((cx, cz) => smooth((front - Math.hypot(cx - x, cz - z)) / 2.5));
      if (front > GRID * 1.6) this.sweep = null;
    }
    if (this.ripples.length) {
      for (const r of this.ripples) r.age += dt;
      this.ripples = this.ripples.filter((r) => r.age * RIPPLE_SPEED < GRID * 1.6 + RIPPLE_WIDTH);
      this.shape();
    }
  }

  private tint(progress: (x: number, z: number) => number) {
    const out = this.color.array as Float32Array;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const cell = y * GRID + x;
        const target = this.to[(x + y) % 2];
        const t = progress(toWorld(x), toWorld(y));
        const rgb = [target.r, target.g, target.b];
        for (let c = 0; c < 3; c++) {
          this.now[cell * 3 + c] = this.from[cell * 3 + c] + (rgb[c] - this.from[cell * 3 + c]) * t;
        }
        for (let v = 0; v < 6; v++) {
          // The two halves of a tile differ slightly, like a fold in paper.
          const fold = 1 + (noise(x, y, v < 3 ? 1 : 2) - 0.5) * 0.05;
          for (let c = 0; c < 3; c++) out[(cell * 6 + v) * 3 + c] = this.now[cell * 3 + c] * fold;
        }
      }
    }
    this.color.needsUpdate = true;
  }

  private shape() {
    const side = GRID + 1;
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        let y = this.relief[j * side + i];
        // Ripples die out at the border, so the board never lifts off its rim.
        const pinned = smooth(Math.min(i, j, GRID - i, GRID - j) / 2.5);
        for (const r of this.ripples) {
          const u = (r.age * RIPPLE_SPEED - Math.hypot(i - EDGE - r.x, j - EDGE - r.z)) / RIPPLE_WIDTH;
          if (u > 0 && u < 1) y += r.height * pinned * Math.sin(Math.PI * u) ** 2;
        }
        this.lift[j * side + i] = y;
      }
    }
    const out = this.position.array as Float32Array;
    let n = 0;
    const put = (i: number, j: number) => {
      out[n++] = i - EDGE;
      out[n++] = this.lift[j * side + i];
      out[n++] = j - EDGE;
    };
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if ((x + y) % 2) {
          put(x, y), put(x, y + 1), put(x + 1, y + 1);
          put(x, y), put(x + 1, y + 1), put(x + 1, y);
        } else {
          put(x, y), put(x, y + 1), put(x + 1, y);
          put(x + 1, y), put(x, y + 1), put(x + 1, y + 1);
        }
      }
    }
    this.position.needsUpdate = true;
  }
}

/** A loop of points around the board, `offset` units outside its edge. */
function outline(offset: number, y: number, rough: number, seed: number): Vector3[] {
  const perSide = 8;
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const points: Vector3[] = [];
  for (let s = 0; s < 4; s++) {
    const [ax, az] = corners[s];
    const [bx, bz] = corners[(s + 1) % 4];
    for (let i = 0; i < perSide; i++) {
      const t = i / perSide;
      const nx = i ? (ax + bx) / 2 : ax * 0.72;
      const nz = i ? (az + bz) / 2 : az * 0.72;
      const out = offset + (noise(s, i, seed) - 0.5) * 2 * rough;
      const along = i ? (noise(i, seed, s) - 0.5) * rough * 1.6 : 0;
      points.push(
        new Vector3(
          (ax + (bx - ax) * t) * EDGE + nx * out + (nx ? 0 : along),
          y + (noise(seed, s, i) - 0.5) * rough,
          (az + (bz - az) * t) * EDGE + nz * out + (nz ? 0 : along),
        ),
      );
    }
  }
  return points;
}

/** Join two loops with a zigzag of triangles. */
function band(a: Vector3[], b: Vector3[]): Triangle[] {
  return a.flatMap((_, i): Triangle[] => {
    const k = (i + 1) % a.length;
    return i % 2
      ? [
          [a[i], b[i], b[k]],
          [a[i], b[k], a[k]],
        ]
      : [
          [a[i], b[i], a[k]],
          [a[k], b[i], b[k]],
        ];
  });
}

const flat = () => new MeshLambertMaterial({ flatShading: true });

/** Everything around the board that never moves, plus the water. */
export class Surroundings {
  readonly group = new Group();
  readonly sea = flat();
  readonly shallow = flat();
  readonly rim = flat();
  readonly cliff = flat();
  /** Rocks out in the water. */
  readonly strays = new Group();
  private readonly clock = { value: 0 };

  constructor() {
    const core = new Vector3(0, -4, 0);

    const water = new PlaneGeometry(136, 136, 38, 38).rotateX(-Math.PI / 2);
    const pos = water.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(
        i,
        pos.getX(i) + (noise(i, 1) - 0.5) * 2,
        SEA + (noise(i, 2) - 0.5) * 0.34,
        pos.getZ(i) + (noise(i, 3) - 0.5) * 2,
      );
    }
    this.sea.onBeforeCompile = (shader) => {
      shader.uniforms.uClock = this.clock;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uClock;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          transformed.y += 0.09 * sin(position.x * 0.55 + uClock * 0.7)
                         + 0.09 * cos(position.z * 0.5 - uClock * 0.55);`,
        );
    };
    this.add(water, this.sea);

    const lip = outline(0.32, -0.12, 0.05, 1);
    const waist = outline(0.24, -0.95, 0.2, 2);
    const foot = outline(0.72, SEA - 0.3, 0.26, 3);
    this.add(facets(band(outline(0, 0, 0, 0), lip), core), this.rim);
    this.add(facets([...band(lip, waist), ...band(waist, foot)], core), this.cliff, true);
    this.add(
      facets(band(outline(0.3, SEA + 0.3, 0, 4), outline(1.55, SEA + 0.28, 0.34, 5)), core),
      this.shallow,
    );

    // A few stray rocks, to give the empty water some scale. They keep clear of
    // the left, where the words go, and are hidden on tall screens (see Stage).
    for (const [x, z, size, turn] of [
      [-3.4, -12.6, 0.9, 1.2],
      [12.7, -4.6, 1.3, 2.2],
      [12.1, 7.4, 0.62, 0.9],
    ]) {
      const stone = roughen(new IcosahedronGeometry(size, 0), size * 0.14, x * 9).scale(1, 0.72, 1);
      const rock = this.add(stone, this.cliff, true, this.strays);
      rock.position.set(x, SEA + size * 0.16, z);
      rock.rotation.y = turn;
      const ring: Vector3[] = Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2;
        const r = size * (1.45 + noise(i, x) * 0.35);
        return new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      });
      const centre = new Vector3();
      const pool = facets(
        ring.map((p, i): Triangle => [centre, p, ring[(i + 1) % 7]]),
        new Vector3(0, -1, 0),
      );
      this.add(pool, this.shallow, false, this.strays).position.set(x, SEA + 0.29, z);
    }
    this.group.add(this.strays);
  }

  drift(dt: number) {
    this.clock.value += dt;
  }

  private add(geometry: BufferGeometry, material: MeshLambertMaterial, casts = false, parent = this.group) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = casts;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}
