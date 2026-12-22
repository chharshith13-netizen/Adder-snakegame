import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { toWorld } from "../game/grid";
import type { Obstacle, ObstacleKind } from "../game/levels";
import { TAU, clamp01, easeOutBack, noise, roughen, smooth } from "./util";

interface Item {
  kind: ObstacleKind;
  x: number;
  z: number;
  turn: number;
  size: number;
  tall: number;
  /** Seconds before this one starts to move, so change spreads like a wave. */
  wait: number;
  leaving: boolean;
}

const CAPACITY = 128;
const SINK = 0.26;
const RISE_AFTER = 0.3;
const RISE = 0.45;
const WAVE_SPEED = 26;
const UP = new Vector3(0, 1, 0);

const solid = () => new MeshLambertMaterial({ flatShading: true });

/** One skirt of a tree, with its brightness baked into its vertices. */
function tier(radius: number, height: number, base: number, turn: number, light: number) {
  const cone = roughen(
    new ConeGeometry(radius, height, 6).rotateY(turn).translate(0, base + height / 2, 0),
    0.022,
    base,
  );
  const color = new Float32Array(cone.getAttribute("position").count * 3).fill(light);
  return cone.setAttribute("color", new BufferAttribute(color, 3));
}

/** Trees, rocks and basalt columns, which sink and rise as levels change. */
export class Obstacles {
  readonly group = new Group();
  readonly tree = new MeshLambertMaterial({ flatShading: true, vertexColors: true });
  readonly bark = solid();
  readonly rock = solid();
  readonly column = solid();

  private readonly meshes: Record<ObstacleKind, InstancedMesh[]>;
  private items: Item[] = [];
  private clock = 0;
  private moving = false;

  constructor() {
    // Three stepped tiers, each lit a little more than the one below, so a tree
    // still reads as a tree when seen from above.
    const foliage = mergeGeometries([
      tier(0.46, 0.56, 0.32, 0, 0.7),
      tier(0.35, 0.54, 0.72, 0.5, 1.02),
      tier(0.22, 0.54, 1.12, 1, 1.42),
    ]);
    const trunk = new CylinderGeometry(0.11, 0.15, 0.6, 5).translate(0, 0.1, 0);
    const boulder = roughen(new IcosahedronGeometry(0.46, 0), 0.06, 7).scale(1, 0.82, 1).translate(0, 0.24, 0);
    // One unit tall with an uneven top. Instances stretch it to their own height.
    // It carries on below ground so its shadow meets it without a gap.
    const pillar = new CylinderGeometry(0.5, 0.56, 1.25, 6).translate(0, 0.375, 0);
    const top = pillar.getAttribute("position");
    for (let i = 0; i < top.count; i++) {
      if (top.getY(i) < 0.9) continue;
      const tilt = noise(Math.round(top.getX(i) * 90), Math.round(top.getZ(i) * 90)) - 0.5;
      top.setY(i, 1 + tilt * 0.3);
    }

    this.meshes = {
      tree: [this.instanced(foliage, this.tree), this.instanced(trunk, this.bark)],
      rock: [this.instanced(boulder, this.rock)],
      column: [this.instanced(pillar, this.column)],
    };
  }

  /** Swap to a new layout. `from` is where the change spreads out from. */
  show(next: Obstacle[], from: { x: number; z: number } | null) {
    const wait = (x: number, z: number) => (from ? Math.hypot(x - from.x, z - from.z) / WAVE_SPEED : 0);
    const old = from ? this.items.filter((i) => !i.leaving) : [];
    this.items = [
      ...old.map((i) => ({ ...i, leaving: true, wait: wait(i.x, i.z) })),
      ...next.map((o): Item => {
        const x = toWorld(o.x);
        const z = toWorld(o.y);
        return {
          kind: o.kind,
          x,
          z,
          turn: noise(o.x, o.y, 5) * TAU,
          size: 0.92 + noise(o.x, o.y, 6) * 0.16,
          // Columns stay low enough that fruit in the cell behind is never hidden.
          tall: o.kind === "column" ? 0.44 + noise(o.x, o.y, 7) * 0.32 : 0.9 + noise(o.x, o.y, 7) * 0.2,
          wait: wait(x, z) + (old.length ? RISE_AFTER : 0),
          leaving: false,
        };
      }),
    ];
    this.clock = from ? 0 : Infinity;
    this.moving = true;
    this.arrange();
  }

  update(dt: number) {
    if (!this.moving) return;
    this.clock += dt;
    this.arrange();
  }

  private arrange() {
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const position = new Vector3();
    const scale = new Vector3();
    const shade = new Color();
    const count: Record<ObstacleKind, number> = { tree: 0, rock: 0, column: 0 };
    let settled = true;

    for (const item of this.items) {
      const t = this.clock - item.wait;
      const grown = item.leaving ? 1 - smooth(t / SINK) : easeOutBack(clamp01(t / RISE));
      if (t < (item.leaving ? SINK : RISE)) settled = false;
      if (grown <= 0.001) continue;

      const wide = item.size * Math.min(1, 0.35 + grown * 0.65);
      matrix.compose(
        position.set(item.x, 0, item.z),
        turn.setFromAxisAngle(UP, item.kind === "column" ? Math.round((item.turn / TAU) * 6) * (TAU / 6) : item.turn),
        scale.set(wide, item.size * item.tall * grown, wide),
      );
      const i = count[item.kind]++;
      shade.setScalar(0.92 + noise(item.x, item.z, 9) * 0.16);
      for (const mesh of this.meshes[item.kind]) {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, shade);
      }
    }

    for (const kind of Object.keys(this.meshes) as ObstacleKind[]) {
      for (const mesh of this.meshes[kind]) {
        mesh.count = count[kind];
        mesh.visible = count[kind] > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    if (settled) {
      this.items = this.items.filter((i) => !i.leaving);
      this.moving = false;
    }
  }

  private instanced(geometry: BufferGeometry, material: MeshLambertMaterial) {
    const mesh = new InstancedMesh(geometry, material, CAPACITY);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Create the colour buffer up front so the shader never needs recompiling.
    mesh.setColorAt(0, new Color(1, 1, 1));
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }
}
