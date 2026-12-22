import {
  ConeGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshLambertMaterial,
  OctahedronGeometry,
  Vector3,
} from "three";
import { toWorld, type Cell } from "../game/grid";
import { clamp01, easeOutBack, facets, roughen } from "./util";

const solid = () => new MeshLambertMaterial({ flatShading: true });

/** Something to eat: pops up out of the ground, bobs, and vanishes when taken. */
class Pickup {
  readonly group = new Group();
  protected readonly item = new Group();
  private shown = 0;
  private visible = false;
  private clock = Math.random() * 10;

  constructor(
    private readonly hover: number,
    private readonly spin: number,
  ) {
    this.group.add(this.item);
    this.group.visible = false;
  }

  place(cell: Cell) {
    this.group.position.set(toWorld(cell.x), 0, toWorld(cell.y));
    this.shown = 0;
    this.visible = true;
  }

  take() {
    this.visible = false;
  }

  update(dt: number, size = 1) {
    this.clock += dt;
    this.shown = clamp01(this.shown + dt * (this.visible ? 3 : -9));
    this.group.visible = this.shown > 0;
    const pop = this.visible ? easeOutBack(this.shown) : this.shown;
    this.item.scale.setScalar(Math.max(0.001, pop * size));
    this.item.position.y = this.hover * pop + Math.sin(this.clock * 2.6) * 0.045;
    this.item.rotation.y = this.clock * this.spin;
  }

  /** 0 when absent, 1 when fully grown. Drives the glow after dark. */
  get presence() {
    return this.visible ? this.shown : 0;
  }

  protected part(mesh: Mesh) {
    mesh.castShadow = true;
    this.item.add(mesh);
    return mesh;
  }
}

export class Fruit extends Pickup {
  readonly skin = solid();
  readonly stem = solid();

  constructor() {
    super(0.42, 0.7);
    this.part(new Mesh(roughen(new IcosahedronGeometry(0.37, 0), 0.025, 4), this.skin));
    const stalk = new ConeGeometry(0.045, 0.2, 4).rotateX(Math.PI).translate(0, 0.42, 0);
    this.part(new Mesh(stalk, this.stem));
    // A leaf folded along its middle.
    const root = new Vector3(0, 0.36, 0);
    const tip = new Vector3(0.36, 0.5, 0.05);
    const left = new Vector3(0.16, 0.42, 0.15);
    const right = new Vector3(0.2, 0.42, -0.11);
    const spine = new Vector3(0.18, 0.5, 0.01);
    const leaf = facets(
      [
        [root, left, spine],
        [left, tip, spine],
        [root, spine, right],
        [spine, tip, right],
      ],
      new Vector3(0.18, 0, 0),
    );
    this.part(new Mesh(leaf, this.stem));
  }
}

export class GemStone extends Pickup {
  readonly face = solid();

  constructor() {
    super(0.52, 1.9);
    this.part(new Mesh(new OctahedronGeometry(0.34, 0).scale(1, 1.4, 1), this.face));
  }
}
