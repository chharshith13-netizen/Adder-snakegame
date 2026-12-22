import {
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  TetrahedronGeometry,
  Vector3,
} from "three";
import { GRID } from "../game/grid";
import { SEA } from "./terrain";
import { TAU } from "./util";

interface Shard {
  position: Vector3;
  velocity: Vector3;
  axis: Vector3;
  angle: number;
  spin: number;
  size: number;
  age: number;
  life: number;
}

const CAPACITY = 420;
const GRAVITY = 17;
const LAND = GRID / 2 + 0.3;

/** Loose facets thrown off by bites, crashes and splashes. */
export class Shards {
  readonly mesh: InstancedMesh;
  private readonly pool: Shard[];
  private cursor = 0;
  private active = false;

  constructor() {
    this.mesh = new InstancedMesh(
      new TetrahedronGeometry(1, 0),
      new MeshLambertMaterial({ flatShading: true }),
      CAPACITY,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.pool = Array.from({ length: CAPACITY }, () => ({
      position: new Vector3(),
      velocity: new Vector3(),
      axis: new Vector3(1, 0, 0),
      angle: 0,
      spin: 0,
      size: 0,
      age: 1,
      life: 0,
    }));
    const none = new Matrix4().makeScale(0, 0, 0);
    const white = new Color(1, 1, 1);
    for (let i = 0; i < CAPACITY; i++) {
      this.mesh.setMatrixAt(i, none);
      this.mesh.setColorAt(i, white);
    }
    this.mesh.visible = false;
  }

  burst(at: Vector3, color: Color, { count = 8, speed = 3.4, up = 4.2, size = 0.14, life = 0.9 } = {}) {
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % CAPACITY;
      const s = this.pool[i];
      const heading = Math.random() * TAU;
      const push = speed * (0.35 + Math.random() * 0.75);
      s.position.copy(at);
      s.velocity.set(Math.cos(heading) * push, up * (0.45 + Math.random() * 0.75), Math.sin(heading) * push);
      s.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      s.angle = Math.random() * TAU;
      s.spin = (Math.random() - 0.5) * 22;
      s.size = size * (0.6 + Math.random() * 0.8);
      s.age = 0;
      s.life = life * (0.75 + Math.random() * 0.6);
      this.mesh.setColorAt(i, color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.active = true;
    this.mesh.visible = true;
  }

  update(dt: number) {
    if (!this.active) return;
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const scale = new Vector3();
    let alive = 0;

    this.pool.forEach((s, i) => {
      if (s.age >= s.life) {
        this.mesh.setMatrixAt(i, matrix.makeScale(0, 0, 0));
        return;
      }
      alive++;
      s.age += dt;
      s.velocity.y -= GRAVITY * dt;
      s.position.addScaledVector(s.velocity, dt);
      s.angle += s.spin * dt;

      const ashore = Math.abs(s.position.x) < LAND && Math.abs(s.position.z) < LAND;
      const floor = s.size * 0.4;
      if (ashore && s.position.y < floor && s.velocity.y < 0 && s.position.y > -0.6) {
        s.position.y = floor;
        s.velocity.multiplyScalar(0.42);
        s.velocity.y *= -0.8;
        s.spin *= 0.4;
      } else if (s.position.y < SEA) {
        s.age = s.life;
      }

      const left = Math.min(1, (s.life - s.age) / 0.28);
      scale.setScalar(Math.max(0, s.size * left));
      this.mesh.setMatrixAt(i, matrix.compose(s.position, turn.setFromAxisAngle(s.axis, s.angle), scale));
    });

    this.mesh.instanceMatrix.needsUpdate = true;
    if (!alive) {
      this.active = false;
      this.mesh.visible = false;
    }
  }
}
