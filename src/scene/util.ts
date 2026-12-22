import { BufferAttribute, BufferGeometry, Vector3 } from "three";

export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;

export const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const smooth = (n: number) => {
  const t = clamp01(n);
  return t * t * (3 - 2 * t);
};

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** Overshoots a little, then settles. */
export const easeOutBack = (t: number) => 1 + 2.5 * (t - 1) ** 3 + 1.5 * (t - 1) ** 2;

/** Frame-rate independent share of the way to a target. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Deterministic noise in [0, 1). The same facet always gets the same value. */
export function noise(x: number, y = 0, z = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Nudge every vertex, moving corners that share a position together. */
export function roughen<T extends BufferGeometry>(geometry: T, amount: number, seed = 0): T {
  const pos = geometry.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = Math.round(pos.getX(i) * 500);
    const y = Math.round(pos.getY(i) * 500);
    const z = Math.round(pos.getZ(i) * 500);
    pos.setXYZ(
      i,
      pos.getX(i) + (noise(x + seed, y, z) - 0.5) * 2 * amount,
      pos.getY(i) + (noise(y + seed, z, x) - 0.5) * 2 * amount,
      pos.getZ(i) + (noise(z + seed, x, y) - 0.5) * 2 * amount,
    );
  }
  return geometry;
}

export type Triangle = [Vector3, Vector3, Vector3];

/** Build a mesh from loose triangles, turning each one to face away from `core`. */
export function facets(triangles: Triangle[], core: Vector3): BufferGeometry {
  const out = new Float32Array(triangles.length * 9);
  const ab = new Vector3();
  const ac = new Vector3();
  const away = new Vector3();
  triangles.forEach(([a, b, c], i) => {
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    away.copy(a).add(b).add(c).divideScalar(3).sub(core);
    const flip = ab.cross(ac).dot(away) < 0;
    [a, flip ? c : b, flip ? b : c].forEach((v, j) => v.toArray(out, i * 9 + j * 3));
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(out, 3));
  geometry.computeVertexNormals();
  return geometry;
}
