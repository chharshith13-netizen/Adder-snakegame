import type { Engine } from "./engine";
import { GRID, cellKey, moved, opposite, sameCell, type Cell, type Dir } from "./grid";

const DIRS: Dir[] = [0, 1, 2, 3];

/** Steps until each body cell is vacated, so paths may cross where the tail was. */
function occupancy(engine: Engine) {
  const until = new Int16Array(GRID * GRID);
  for (let i = 0; i < engine.length; i++) {
    const cell = engine.trail[i];
    if (cell.x >= 0) until[cellKey(cell)] = engine.length - i;
  }
  return until;
}

/** How many cells can be reached from here, treating the body as solid. */
function room(engine: Engine, from: Cell, until: Int16Array) {
  const seen = new Uint8Array(GRID * GRID);
  const stack = [from];
  seen[cellKey(from)] = 1;
  let count = 0;
  while (stack.length) {
    const cell = stack.pop()!;
    count++;
    for (const dir of DIRS) {
      const n = moved(cell, dir);
      if (engine.isWall(n) || seen[cellKey(n)] || until[cellKey(n)] > 1) continue;
      seen[cellKey(n)] = 1;
      stack.push(n);
    }
  }
  return count;
}

/** Picks a direction for the snake that plays itself behind the menu. */
export function autopilot(engine: Engine): Dir {
  const until = occupancy(engine);
  const options = DIRS.filter(
    (dir) => dir !== opposite(engine.dir) && !engine.hazardAt(moved(engine.head, dir)),
  );
  if (!options.length) return engine.dir;

  const roomy = options.filter((dir) => room(engine, moved(engine.head, dir), until) >= engine.length);

  if (engine.fruit) {
    const first = new Int8Array(GRID * GRID).fill(-1);
    let frontier: Cell[] = [];
    for (const dir of roomy) {
      const cell = moved(engine.head, dir);
      first[cellKey(cell)] = dir;
      frontier.push(cell);
    }
    for (let depth = 2; frontier.length; depth++) {
      const next: Cell[] = [];
      for (const cell of frontier) {
        if (sameCell(cell, engine.fruit)) return first[cellKey(cell)] as Dir;
        for (const dir of DIRS) {
          const n = moved(cell, dir);
          if (engine.isWall(n) || first[cellKey(n)] >= 0 || until[cellKey(n)] >= depth) continue;
          first[cellKey(n)] = first[cellKey(cell)];
          next.push(n);
        }
      }
      frontier = next;
    }
  }

  // No safe route to the fruit: head for the most open space.
  const pool = roomy.length ? roomy : options;
  return pool.reduce((best, dir) =>
    room(engine, moved(engine.head, dir), until) > room(engine, moved(engine.head, best), until)
      ? dir
      : best,
  );
}
