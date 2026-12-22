import type { Pose } from "../scene/snake";
import { Stage, type Slot } from "../scene/stage";
import { autopilot } from "./autopilot";
import { Engine, type Bite, type Cause } from "./engine";
import { opposite, type Cell, type Dir } from "./grid";
import { LEVEL_COUNT, getLevel, type Level } from "./levels";
import { Sound } from "./sound";
import { read, write } from "./storage";
import { WORLDS } from "./worlds";

export type Phase =
  | "title" // menu, with a snake playing itself
  | "ready" // level laid out, waiting for the first turn
  | "playing"
  | "paused"
  | "clearing" // last fruit eaten, next level on its way
  | "dying"
  | "over"; // results, same layout as the title

export const inMenu = (phase: Phase) => phase === "title" || phase === "over";

export interface Snapshot {
  phase: Phase;
  /** Index into WORLDS of the palette on screen. */
  world: number;
  /** Level being played, or last played. */
  level: number;
  /** Level the next run will start from. */
  startLevel: number;
  score: number;
  best: number;
  newBest: boolean;
  eaten: number;
  goal: number;
  cause: Cause | null;
  muted: boolean;
}

/** Points floating up from something eaten. */
export interface Pop {
  id: number;
  x: number;
  y: number;
  text: string;
  big: boolean;
}

/** How far into a cell the jaws are when they close on what is in it. */
const MOUTH = 0.4;
/** Seconds to swerve once you are nose to nose with something solid. */
const GRACE = 0.09;
const PUT_AWAY = 0.22;
const UNROLL = 0.5;
const DEMO_SPEED = 5;
const DEMO_LENGTH = 10;

export class Game {
  private readonly stage: Stage;
  private readonly sound = new Sound();
  private readonly watchers = new Set<() => void>();
  private readonly popWatchers = new Set<(pop: Pop) => void>();
  private state: Snapshot;
  private engine: Engine;

  private raf = 0;
  private last = 0;
  /** Seconds since the current phase began. */
  private clock = 0;
  /** How far the head is from its last cell (0) to its next (1). */
  private progress = 1;
  private steps = 0;
  private bite: Bite = null;
  /** Seconds spent up against something solid. */
  private hold = 0;
  /** Eases back up to full speed after a pause. */
  private tempo = 1;
  private reveal = 0;
  /** The previous snake, while it is being put away. */
  private leaving: Pose | null = null;
  private firstTurn: Dir | null = null;
  private pausedFrom: "playing" | "ready" = "playing";
  private bestBefore: number;
  private pops = 0;

  /** Throws if WebGL is unavailable. */
  constructor(host: HTMLElement) {
    this.stage = new Stage(host);
    this.stage.calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const splash = this.stage.snake.onSplash;
    this.stage.snake.onSplash = (x, z) => {
      splash?.(x, z);
      this.sound.splash();
    };

    const startLevel = Math.min(LEVEL_COUNT, Math.max(1, Number(read("level")) || 1));
    const level = getLevel(startLevel);
    this.sound.muted = read("muted") === "yes";
    this.bestBefore = Math.max(0, Number(read("best")) || 0);
    this.state = {
      phase: "title",
      world: level.world,
      level: startLevel,
      startLevel,
      score: 0,
      best: this.bestBefore,
      newBest: false,
      eaten: 0,
      goal: level.goal,
      cause: null,
      muted: this.sound.muted,
    };
    this.engine = this.build(level, true);
    this.stage.show(WORLDS[level.world], level.obstacles, null);
    this.raf = requestAnimationFrame(this.tick);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.sound.dispose();
    this.stage.dispose();
  }

  // For React's useSyncExternalStore.
  subscribe = (watcher: () => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };
  snapshot = () => this.state;

  onPop(watcher: (pop: Pop) => void) {
    this.popWatchers.add(watcher);
    return () => void this.popWatchers.delete(watcher);
  }

  frameTo(width: number, height: number, slot: Slot) {
    this.stage.frameTo(width, height, slot);
  }

  // ---- Things the player can do ----

  play() {
    if (!inMenu(this.state.phase)) return;
    this.sound.unlock();
    this.sound.tick();
    this.bestBefore = this.state.best;
    this.set({ score: 0, newBest: false, cause: null });
    this.load(this.state.startLevel, "ready");
  }

  /** Choose where the next run starts. The island changes to show it. */
  select(level: number) {
    const { phase, startLevel } = this.state;
    const next = Math.min(LEVEL_COUNT, Math.max(1, level));
    if (!inMenu(phase) || next === startLevel) return;
    // Arrow keys still being mashed after a crash are not a choice of level.
    if (phase === "over" && this.clock < 0.6) return;
    this.sound.unlock();
    this.sound.tick();
    write("level", String(next));
    this.set({ startLevel: next });
    this.load(next, phase);
  }

  turn(dir: Dir) {
    const { phase } = this.state;
    if (phase === "ready") {
      this.sound.unlock();
      if (dir !== opposite(this.engine.dir)) this.firstTurn = dir;
    } else if (phase === "playing") {
      const took = this.hold > 0 ? this.engine.swerve(dir) : this.engine.turn(dir);
      if (took) this.sound.turn();
    }
  }

  /** Set off in the direction the snake is already facing. */
  go() {
    this.turn(this.engine.dir);
  }

  pause() {
    const { phase } = this.state;
    if (phase !== "playing" && phase !== "ready") return;
    this.pausedFrom = phase;
    this.enter("paused");
  }

  resume() {
    if (this.state.phase !== "paused") return;
    this.sound.unlock();
    this.tempo = 0.25;
    this.enter(this.pausedFrom);
  }

  quit() {
    if (this.state.phase === "paused") this.load(this.state.startLevel, "title");
  }

  toggleSound() {
    this.sound.muted = !this.sound.muted;
    write("muted", this.sound.muted ? "yes" : "no");
    this.set({ muted: this.sound.muted });
    this.sound.unlock();
    this.sound.tick();
  }

  // ---- Clockwork ----

  private set(patch: Partial<Snapshot>) {
    this.state = { ...this.state, ...patch };
    this.watchers.forEach((w) => w());
  }

  private enter(phase: Phase, patch: Partial<Snapshot> = {}) {
    this.clock = 0;
    this.set({ phase, ...patch });
  }

  private build(level: Level, demo: boolean) {
    // The menu's snake never finishes a level and never gets too long.
    return demo ? new Engine({ ...level, goal: Infinity }, Math.random, DEMO_LENGTH) : new Engine(level);
  }

  private load(number: number, phase: Phase) {
    const level = getLevel(number);
    const from = this.engine.head;
    this.renew(level, inMenu(phase));
    this.stage.show(WORLDS[level.world], level.obstacles, from);
    this.enter(phase, {
      world: level.world,
      ...(phase === "over" ? {} : { level: number, eaten: 0, goal: level.goal }),
    });
  }

  /** Put the current snake away and bring out a new one. */
  private renew(level: Level, demo: boolean) {
    this.leaving =
      this.stage.snake.intact && this.reveal > 0 && !this.leaving
        ? { ...this.pose(), trail: [...this.engine.trail] }
        : this.leaving;
    this.engine = this.build(level, demo);
    this.progress = 1;
    this.steps = 0;
    this.bite = null;
    this.hold = 0;
    this.tempo = 1;
    this.reveal = 0;
    this.firstTurn = null;
    this.stage.fruit.take();
    this.stage.gem.take();
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min(0.2, (now - this.last) / 1000) : 0;
    this.last = now;
    this.clock += dt;

    this.swap(dt);
    if (!this.leaving && this.reveal >= 1) this.advance(dt);
    this.stage.frame(dt, this.pose(), this.gemSize());
  };

  private swap(dt: number) {
    if (this.leaving) {
      this.leaving = { ...this.leaving, reveal: this.leaving.reveal - dt / PUT_AWAY };
      if (this.leaving.reveal > 0) return;
      this.leaving = null;
    }
    if (this.reveal >= 1) return;
    if (this.reveal === 0) {
      this.stage.snake.reset();
      if (this.engine.fruit) this.stage.fruit.place(this.engine.fruit);
    }
    this.reveal = Math.min(1, this.reveal + dt / UNROLL);
  }

  private advance(dt: number) {
    switch (this.state.phase) {
      case "title":
      case "over":
        if (this.stage.snake.intact) this.travel(dt, DEMO_SPEED, true);
        else if (this.clock > 1.8) this.renew(this.engine.level, true);
        break;
      case "ready":
        if (this.firstTurn !== null) {
          this.engine.turn(this.firstTurn);
          this.firstTurn = null;
          this.enter("playing");
        }
        break;
      case "playing":
        this.tempo = Math.min(1, this.tempo + dt * 1.1);
        if (this.engine.age(dt)) this.stage.gem.take();
        this.travel(dt * this.tempo, this.engine.level.speed, false);
        break;
      case "clearing":
        this.progress = Math.min(1, this.progress + dt * this.engine.level.speed);
        if (this.clock > 0.55) this.load(this.state.level + 1, "ready");
        break;
      case "dying":
        if (this.clock > (this.state.cause === "edge" ? 1.15 : 1)) this.enter("over");
        break;
    }
  }

  private travel(dt: number, speed: number, demo: boolean) {
    this.progress += dt * speed;
    if (this.bite && this.progress >= MOUTH) this.swallow(demo);

    while (this.progress >= 1 && this.state.phase !== "clearing") {
      if (demo) this.engine.turn(autopilot(this.engine));
      const { hazard, dir } = this.engine.next();
      if (hazard) {
        this.progress = 1;
        if (demo) return this.renew(this.engine.level, true);
        this.hold += dt;
        if (this.hold >= GRACE) this.crash(hazard, dir);
        return;
      }
      this.hold = 0;
      this.bite = this.engine.step();
      this.steps++;
      this.progress -= 1;
      if (this.bite && this.progress >= MOUTH) this.swallow(demo);
    }
  }

  private swallow(demo: boolean) {
    const { engine, stage } = this;
    const cell = engine.head;
    const gem = this.bite === "gem";
    this.bite = null;
    stage.snake.swallow();

    if (gem) {
      const { points } = engine.eatGem();
      stage.gem.take();
      stage.burst(cell, "gem", 14);
      if (demo) return;
      this.sound.gem();
      this.award(points, cell, true);
      return;
    }

    const gemWasOut = engine.gem !== null;
    const { points, cleared } = engine.eatFruit();
    stage.burst(cell, "fruit", 10);
    stage.ripple(cell, 0.08);
    if (engine.fruit) stage.fruit.place(engine.fruit);
    else stage.fruit.take();
    if (engine.gem && !gemWasOut) stage.gem.place(engine.gem.cell);
    if (demo) return;

    this.sound.eat(engine.eaten - 1);
    this.award(points, cell, false);
    this.set({ eaten: engine.eaten });
    if (cleared) {
      stage.gem.take();
      stage.ripple(cell, 0.2);
      this.sound.clear();
      this.enter("clearing");
    }
  }

  private award(points: number, cell: Cell, big: boolean) {
    const score = this.state.score + points;
    const best = Math.max(this.state.best, score);
    if (best > this.state.best) write("best", String(best));
    this.set({ score, best, newBest: score > this.bestBefore });
    const pop: Pop = { id: ++this.pops, ...this.stage.toScreen(cell), text: `+${points}`, big };
    this.popWatchers.forEach((w) => w(pop));
  }

  private crash(cause: Cause, dir: Dir) {
    if (cause === "edge") {
      this.stage.snake.slip(dir, this.engine.level.speed);
      this.sound.slip();
    } else {
      this.stage.snake.shatter(this.stage.color("snake"));
      this.stage.shake(1);
      this.sound.crash();
    }
    navigator.vibrate?.(cause === "edge" ? 30 : 60);
    this.enter("dying", { cause });
  }

  private pose(): Pose {
    if (this.leaving) return this.leaving;
    const { trail, length, grew } = this.engine;
    const progress = Math.min(1, this.progress);
    return { trail, length, grew, progress, travelled: this.steps + progress, reveal: this.reveal };
  }

  /** Gems shrink as their time runs out, and flutter just before they go. */
  private gemSize() {
    const { gem } = this.engine;
    if (!gem) return 1;
    const flutter = gem.left < 1.8 ? Math.sin(gem.left * 22) * 0.1 : 0;
    return 0.55 + (gem.left / gem.life) * 0.5 + flutter;
  }
}
