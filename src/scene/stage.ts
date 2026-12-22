import {
  AmbientLight,
  Color,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  RingGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { toWorld, type Cell } from "../game/grid";
import type { Obstacle } from "../game/levels";
import { WORLDS, type World } from "../game/worlds";
import { Obstacles } from "./obstacles";
import { Fruit, GemStone } from "./pickups";
import { Shards } from "./shards";
import { SnakeMesh, type Pose } from "./snake";
import { Board, SEA, Surroundings } from "./terrain";
import { DEG, damp, easeInOut, lerp, noise } from "./util";

/** The part of the screen, in pixels, that the island should fill. */
export interface Slot {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FOV = 26;
/** Camera height above the horizon. High enough to read the grid like a map. */
const TILT = 58 * DEG;
const PALETTE_TIME = 1.05;
const GLIDE_TIME = 0.95;
const FILL = { azimuth: 215 * DEG, elevation: 34 * DEG };

/** Points that must stay inside the slot: the board, its cliff, and tall things at the back. */
const EXTENT = [-1, 1].flatMap((s) => [
  [8 * s, 0, -8],
  [8 * s, 0, 8],
  [8.4 * s, SEA, 8.5],
  [7.6 * s, 1.1, -7.4],
]);

const PAINTS = [
  "sea",
  "shallow",
  "rim",
  "cliff",
  "tree",
  "bark",
  "rock",
  "column",
  "snake",
  "pattern",
  "eye",
  "fruit",
  "stem",
  "gem",
  "shade",
] as const;

type Paint = (typeof PAINTS)[number];

interface Mood {
  colors: Record<Paint, Color>;
  azimuth: number;
  elevation: number;
  glow: number;
}

function moodOf(world: World): Mood {
  return {
    colors: Object.fromEntries(PAINTS.map((k) => [k, new Color(world[k])])) as Record<Paint, Color>,
    azimuth: world.azimuth * DEG,
    elevation: world.elevation * DEG,
    glow: world.glow,
  };
}

const aim = (azimuth: number, elevation: number, out: Vector3) =>
  out.set(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    -Math.cos(azimuth) * Math.cos(elevation),
  );

/** Everything you can see on the canvas. Knows nothing about the rules. */
export class Stage {
  /** Set for people who ask their system for less motion. */
  calm = false;

  readonly shards = new Shards();
  readonly snake = new SnakeMesh(this.shards);
  readonly fruit = new Fruit();
  readonly gem = new GemStone();

  private readonly canvas = document.createElement("canvas");
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 1, 300);
  private readonly ambient = new AmbientLight();
  private readonly fill = new DirectionalLight();
  private readonly sun = new DirectionalLight();
  private readonly lamp = new PointLight(0xffffff, 0, 7, 1.6);
  private readonly board = new Board();
  private readonly land = new Surroundings();
  private readonly obstacles = new Obstacles();
  private readonly splash = new Mesh(
    new RingGeometry(0.72, 1, 9).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ transparent: true, depthWrite: false }),
  );

  private mood = moodOf(WORLDS[0]);
  private fade: { from: Mood; to: Mood; t: number } | null = null;

  private width = 1;
  private height = 1;
  private slot: Slot | null = null;
  private glide: { from: Slot; to: Slot; t: number } | null = null;

  private tremor = 0;
  private clock = 0;
  private splashed = 1;

  private ratio = 1;
  /** Smoothed seconds per frame, and how long since the ratio last changed. */
  private pace = 1 / 60;
  private settle = 0;
  /** What things were like before a lower ratio that is still on trial. */
  private before: { ratio: number; pace: number } | null = null;
  private tuned = false;

  /** Throws if the browser cannot give us a WebGL context. */
  constructor(host: HTMLElement) {
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.ratio);
    this.canvas.style.cssText = "display:block;width:100%;height:100%";
    this.canvas.setAttribute("aria-hidden", "true");
    host.appendChild(this.canvas);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.radius = 1.4;
    Object.assign(this.sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 70 });
    aim(FILL.azimuth, FILL.elevation, this.fill.position).multiplyScalar(30);

    this.splash.position.y = SEA + 0.34;
    this.splash.visible = false;

    this.scene.background = this.mood.colors.sea;
    this.scene.add(
      this.ambient,
      this.fill,
      this.sun,
      this.sun.target,
      this.lamp,
      this.board.mesh,
      this.land.group,
      this.obstacles.group,
      this.snake.group,
      this.fruit.group,
      this.gem.group,
      this.shards.mesh,
      this.splash,
    );
    this.snake.onSplash = (x, z) => this.plunge(x, z);
  }

  dispose() {
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) m.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  /** Change level: palette, light and obstacles, spreading out from a cell. */
  show(world: World, obstacles: Obstacle[], from: Cell | null) {
    const origin = from && !this.calm ? { x: toWorld(from.x), z: toWorld(from.y) } : null;
    this.obstacles.show(obstacles, origin);
    this.board.recolor(new Color(world.boardA), new Color(world.boardB), origin);
    if (origin) this.board.ripple(origin.x, origin.z, 0.34);

    const to = moodOf(world);
    if (from) {
      const copy = moodOf(world);
      for (const k of PAINTS) copy.colors[k].copy(this.mood.colors[k]);
      Object.assign(copy, {
        azimuth: this.mood.azimuth,
        elevation: this.mood.elevation,
        glow: this.mood.glow,
      });
      this.fade = { from: copy, to, t: 0 };
    } else {
      this.fade = null;
      this.blend(to, to, 1);
    }
  }

  color(name: Paint) {
    return this.mood.colors[name];
  }

  ripple(cell: Cell, height: number) {
    if (!this.calm) this.board.ripple(toWorld(cell.x), toWorld(cell.y), height);
  }

  burst(cell: Cell, name: Paint, count: number) {
    this.shards.burst(new Vector3(toWorld(cell.x), 0.45, toWorld(cell.y)), this.color(name), { count });
  }

  shake(strength: number) {
    if (!this.calm) this.tremor = Math.max(this.tremor, strength);
  }

  /**
   * Tell the camera how big the view is and where the island goes. A new window
   * size jumps straight there, a new layout at the same size glides.
   */
  frameTo(width: number, height: number, slot: Slot) {
    if (width < 2 || height < 2 || slot.w < 2 || slot.h < 2) return;
    const resized = width !== this.width || height !== this.height;
    if (resized) {
      this.width = width;
      this.height = height;
      this.renderer.setSize(width, height, false);
      this.land.strays.visible = width > height * 1.25;
    }
    const target = this.glide?.to ?? this.slot;
    const same =
      target &&
      Math.abs(target.x - slot.x) + Math.abs(target.y - slot.y) + Math.abs(target.w - slot.w) + Math.abs(target.h - slot.h) < 1;
    if (same && !resized) return;
    if (!this.slot || resized || this.calm) {
      this.slot = { ...slot };
      this.glide = null;
    } else {
      this.glide = { from: { ...this.slot }, to: { ...slot }, t: 0 };
    }
  }

  /** Where a point above the board appears, in pixels from the top left. */
  toScreen(cell: Cell, up = 0.8) {
    const p = new Vector3(toWorld(cell.x), up, toWorld(cell.y)).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  frame(dt: number, pose: Pose, gemSize: number) {
    this.clock += dt;

    if (this.fade) {
      this.fade.t = Math.min(1, this.fade.t + dt / PALETTE_TIME);
      this.blend(this.fade.from, this.fade.to, easeInOut(this.fade.t));
      if (this.fade.t >= 1) this.fade = null;
    }

    if (!this.calm) this.land.drift(dt);
    this.board.update(dt);
    this.obstacles.update(dt);
    this.fruit.update(dt);
    this.gem.update(dt, gemSize);
    this.snake.update(dt, pose, { base: this.color("snake"), mark: this.color("pattern") });
    this.shards.update(dt);

    this.lamp.position.copy(this.fruit.group.position).setY(1.15);
    this.lamp.intensity = this.mood.glow * this.fruit.presence * (9 + Math.sin(this.clock * 3.1) * 0.8);

    if (this.splashed < 1) {
      this.splashed = Math.min(1, this.splashed + dt / 0.9);
      const wide = 0.4 + (1 - (1 - this.splashed) ** 3) * 2.6;
      this.splash.scale.set(wide, 1, wide);
      (this.splash.material as MeshBasicMaterial).opacity = (1 - this.splashed) * 0.85;
      this.splash.visible = this.splashed < 1;
    }

    if (this.glide) {
      this.glide.t = Math.min(1, this.glide.t + dt / GLIDE_TIME);
      const { from, to } = this.glide;
      const t = easeInOut(this.glide.t);
      this.slot = {
        x: lerp(from.x, to.x, t),
        y: lerp(from.y, to.y, t),
        w: lerp(from.w, to.w, t),
        h: lerp(from.h, to.h, t),
      };
      if (this.glide.t >= 1) this.glide = null;
    }

    this.point(dt);
    this.renderer.render(this.scene, this.camera);
    this.adapt(dt);
  }

  private plunge(x: number, z: number) {
    this.splash.position.x = x;
    this.splash.position.z = z;
    (this.splash.material as MeshBasicMaterial).color.copy(this.color("shallow"));
    this.splashed = 0;
    this.splash.visible = true;
    this.shards.burst(new Vector3(x, SEA + 0.1, z), this.color("shallow"), {
      count: 22,
      speed: 2.4,
      up: 7.5,
      size: 0.15,
      life: 1.1,
    });
  }

  /**
   * Mix two moods and apply the result. The lights are balanced so that level
   * ground in full sun comes out at exactly its palette colour, and level ground
   * in shadow at that colour times `shade`.
   */
  private blend(from: Mood, to: Mood, t: number) {
    const { mood } = this;
    for (const k of PAINTS) mood.colors[k].lerpColors(from.colors[k], to.colors[k], t);
    mood.azimuth = lerp(from.azimuth, to.azimuth, t);
    mood.elevation = lerp(from.elevation, to.elevation, t);
    mood.glow = lerp(from.glow, to.glow, t);

    const c = mood.colors;
    this.land.sea.color.copy(c.sea);
    this.land.shallow.color.copy(c.shallow);
    this.land.rim.color.copy(c.rim);
    this.land.cliff.color.copy(c.cliff);
    this.obstacles.tree.color.copy(c.tree);
    this.obstacles.bark.color.copy(c.bark);
    this.obstacles.rock.color.copy(c.rock);
    this.obstacles.column.color.copy(c.column);
    this.snake.paint(c.snake, c.pattern);
    this.snake.eye.color.copy(c.eye);
    this.snake.tongue.color.copy(c.fruit);
    this.fruit.skin.color.copy(c.fruit);
    this.fruit.stem.color.copy(c.stem);
    this.gem.face.color.copy(c.gem);
    // After dark, things you can eat give off a little light of their own.
    this.fruit.skin.emissive.copy(c.fruit).multiplyScalar(mood.glow * 0.4);
    this.gem.face.emissive.copy(c.gem).multiplyScalar(mood.glow * 0.3);
    this.lamp.color.copy(c.fruit);

    this.ambient.color.copy(c.shade);
    this.ambient.intensity = Math.PI * 0.84;
    this.fill.color.copy(c.shade);
    this.fill.intensity = (Math.PI * 0.16) / Math.sin(FILL.elevation);
    this.sun.color.setRGB(1 - c.shade.r, 1 - c.shade.g, 1 - c.shade.b);
    this.sun.intensity = Math.PI / Math.sin(mood.elevation);
    aim(mood.azimuth, mood.elevation, this.sun.position).multiplyScalar(34);
  }

  /** Pull the camera back until the island just fits its slot, then centre it. */
  private point(dt: number) {
    if (!this.slot) return;
    const { width, height, slot, camera } = this;
    const tan = Math.tan((FOV / 2) * DEG);
    const aspect = width / height;
    const sin = Math.sin(TILT);
    const cos = Math.cos(TILT);

    const outline = (distance: number) => {
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      for (const [x, y, z] of EXTENT) {
        const depth = distance - (y * sin + z * cos);
        const px = ((x / (depth * tan * aspect) + 1) * width) / 2;
        const py = ((1 - (y * cos - z * sin) / (depth * tan)) * height) / 2;
        left = Math.min(left, px);
        right = Math.max(right, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
      }
      return { left, right, top, bottom };
    };

    let near = 16;
    let far = 260;
    for (let i = 0; i < 20; i++) {
      const mid = (near + far) / 2;
      const o = outline(mid);
      if (o.right - o.left <= slot.w && o.bottom - o.top <= slot.h) far = mid;
      else near = mid;
    }
    const o = outline(far);
    const dx = slot.x + slot.w / 2 - (o.left + o.right) / 2;
    const dy = slot.y + slot.h / 2 - (o.top + o.bottom) / 2;

    this.tremor = Math.max(0, this.tremor - dt * 2.4);
    const jolt = this.tremor ** 2 * 26;
    const sx = (noise(this.clock * 31) - 0.5) * jolt;
    const sy = (noise(this.clock * 37) - 0.5) * jolt;

    camera.position.set(0, sin * far, cos * far);
    camera.lookAt(0, 0, 0);
    camera.aspect = aspect;
    camera.near = Math.max(1, far - 60);
    camera.far = far + 120;
    camera.setViewOffset(width, height, -dx + sx, -dy + sy, width, height);
    camera.updateMatrixWorld();
  }

  /** Trade sharpness for speed on machines that cannot keep up. */
  private adapt(dt: number) {
    if (this.tuned || dt <= 0) return;
    this.pace = lerp(this.pace, dt, damp(3, dt));
    this.settle += dt;
    if (this.settle < 1.5) return;
    if (this.before) {
      if (this.pace > this.before.pace * 0.9) {
        // Fewer pixels did not help, so pixels were never the problem. A phone
        // saving power runs at 30 frames a second however little we draw.
        this.sharpen(this.before.ratio);
        this.tuned = true;
        return;
      }
      this.before = null;
    }
    if (this.pace < 1 / 42 || this.ratio <= 0.75) return;
    this.before = { ratio: this.ratio, pace: this.pace };
    this.sharpen(Math.max(0.75, this.ratio * 0.75));
  }

  private sharpen(ratio: number) {
    this.ratio = ratio;
    this.settle = 0;
    this.renderer.setPixelRatio(ratio);
  }
}
