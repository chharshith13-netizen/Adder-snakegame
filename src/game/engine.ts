import { GRID, RIGHT, cellKey, inBounds, moved, opposite, sameCell, type Cell, type Dir } from "./grid";
import { FRUIT_POINTS, type Level, type ObstacleKind } from "./levels";

/** What ended the run. */
export type Cause = "edge" | "self" | ObstacleKind;

export type Bite = "fruit" | "gem" | null;

export interface Gem {
  cell: Cell;
  /** Seconds left before it is gone. */
  left: number;
  life: number;
}

/** Turns remembered ahead of time, so a quick up-then-left is never lost. */
const MAX_QUEUED_TURNS = 3;
const GEM_EVERY = 4;
const GEM_LIFE = 7;

/** The rules for one level. No rendering, no timers, no input devices. */
export class Engine {
  /** Every cell the head has visited, newest first. The body is the first `length`. */
  trail: Cell[] = [];
  length: number;
  dir: Dir = RIGHT;
  fruit: Cell | null = null;
  gem: Gem | null = null;
  eaten = 0;
  /** True when the last step made the snake longer, so its tail stayed put. */
  grew = false;

  private readonly walls = new Map<number, ObstacleKind>();
  private queue: Dir[] = [];
  private owed = 0;

  constructor(
    readonly level: Level,
    private readonly random: () => number = Math.random,
    private readonly maxLength = Infinity,
  ) {
    this.length = level.startLength;
    for (const o of level.obstacles) this.walls.set(cellKey(o), o.kind);
    // Two spare cells behind the tail give its tip some path to lie on.
    for (let i = 0; i < this.length + 2; i++) {
      this.trail.push({ x: level.start.x - i, y: level.start.y });
    }
    this.fruit = this.openCell();
  }

  get head() {
    return this.trail[0];
  }

  /** Queue a turn. Returns false if it would do nothing or double back. */
  turn(dir: Dir): boolean {
    const facing = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    if (dir === facing || dir === opposite(facing)) return false;
    if (this.queue.length >= MAX_QUEUED_TURNS) return false;
    this.queue.push(dir);
    return true;
  }

  /** Throw away queued turns and steer now. Used for last-moment saves. */
  swerve(dir: Dir): boolean {
    if (dir === opposite(this.dir)) return false;
    this.queue = [dir];
    return true;
  }

  /** Where the next step leads, and what is in the way. */
  next(): { dir: Dir; cell: Cell; hazard: Cause | null } {
    const dir = this.queue[0] ?? this.dir;
    const cell = moved(this.head, dir);
    return { dir, cell, hazard: this.hazardAt(cell) };
  }

  hazardAt(cell: Cell): Cause | null {
    if (!inBounds(cell)) return "edge";
    const wall = this.walls.get(cellKey(cell));
    if (wall) return wall;
    // The tail moves out of its cell as the head moves in, unless we are growing.
    const solid = this.owed > 0 ? this.length : this.length - 1;
    for (let i = 0; i < solid; i++) if (sameCell(this.trail[i], cell)) return "self";
    return null;
  }

  isWall(cell: Cell) {
    return !inBounds(cell) || this.walls.has(cellKey(cell));
  }

  /** Move one cell. Call only when `next()` reports no hazard. */
  step(): Bite {
    const { dir, cell } = this.next();
    this.queue.shift();
    this.dir = dir;
    this.trail.unshift(cell);

    let bite: Bite = null;
    if (this.fruit && sameCell(cell, this.fruit)) {
      bite = "fruit";
      this.owed += this.level.growth;
    } else if (this.gem && sameCell(cell, this.gem.cell)) {
      bite = "gem";
    }

    this.grew = this.owed > 0 && this.length < this.maxLength;
    if (this.owed > 0) this.owed--;
    if (this.grew) this.length++;
    this.trail.length = Math.min(this.trail.length, this.length + 2);
    return bite;
  }

  /** Swallow the fruit under the head and grow the next one. */
  eatFruit(): { points: number; cleared: boolean } {
    this.eaten++;
    this.fruit = null;
    const cleared = this.eaten >= this.level.goal;
    if (cleared) {
      this.gem = null;
    } else {
      this.fruit = this.openCell();
      if (!this.gem && this.eaten % GEM_EVERY === 0) {
        const cell = this.openCell();
        if (cell) this.gem = { cell, left: GEM_LIFE, life: GEM_LIFE };
      }
    }
    return { points: FRUIT_POINTS * this.level.number, cleared };
  }

  /** Fresh gems are worth five fruit, fading to one as they shrink. */
  eatGem(): { points: number } {
    const fresh = this.gem ? this.gem.left / this.gem.life : 0;
    this.gem = null;
    return { points: FRUIT_POINTS * this.level.number * Math.max(1, Math.ceil(fresh * 5)) };
  }

  /** Age the gem. Returns true at the moment it disappears. */
  age(seconds: number): boolean {
    if (!this.gem) return false;
    this.gem.left -= seconds;
    if (this.gem.left > 0) return false;
    this.gem = null;
    return true;
  }

  private openCell(): Cell | null {
    const near: Cell[] = [];
    const open: Cell[] = [];
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const cell = { x, y };
        if (this.walls.has(cellKey(cell))) continue;
        if (this.trail.slice(0, this.length).some((c) => sameCell(c, cell))) continue;
        if (this.fruit && sameCell(this.fruit, cell)) continue;
        if (this.gem && sameCell(this.gem.cell, cell)) continue;
        const distance = Math.abs(x - this.head.x) + Math.abs(y - this.head.y);
        (distance < 4 ? near : open).push(cell);
      }
    }
    const pool = open.length ? open : near;
    return pool.length ? pool[Math.floor(this.random() * pool.length)] : null;
  }
}
