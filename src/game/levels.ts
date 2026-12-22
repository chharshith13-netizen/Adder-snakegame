import { GRID, type Cell } from "./grid";

export type ObstacleKind = "tree" | "rock" | "column";

export interface Obstacle extends Cell {
  kind: ObstacleKind;
}

interface LevelSpec {
  /** Cells travelled per second. */
  speed: number;
  /** Fruit needed to finish the level. */
  goal: number;
  /** Cells added to the snake per fruit. */
  growth: number;
  startLength: number;
  /** One line that says what is new. */
  note: string;
  /** t tree, r rock, c basalt column, S where the head starts (facing right). */
  map: string[];
}

export interface Level {
  number: number;
  /** Which hour of the day it is, as an index into WORLDS. */
  world: number;
  speed: number;
  goal: number;
  growth: number;
  startLength: number;
  note: string;
  start: Cell;
  obstacles: Obstacle[];
}

const SPECS: LevelSpec[] = [
  {
    speed: 5.5,
    goal: 6,
    growth: 1,
    startLength: 4,
    note: "Open ground. Gems shrink, so be quick.",
    map: [
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      ".....S.........",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
      "...............",
    ],
  },
  {
    speed: 6.2,
    goal: 8,
    growth: 1,
    startLength: 4,
    note: "A little faster, with four trees.",
    map: [
      "...............",
      "...............",
      "...............",
      "...t.......t...",
      "...............",
      "...............",
      "...............",
      ".....S.........",
      "...............",
      "...............",
      "...............",
      "...t.......t...",
      "...............",
      "...............",
      "...............",
    ],
  },
  {
    speed: 6.9,
    goal: 9,
    growth: 1,
    startLength: 5,
    note: "Two stone walls.",
    map: [
      "...............",
      "...............",
      "....c..........",
      "....c.....t....",
      "....c..........",
      "....c..........",
      "...............",
      ".....S.........",
      "...............",
      "..........c....",
      "..........c....",
      "....t.....c....",
      "..........c....",
      "...............",
      "...............",
    ],
  },
  {
    speed: 7.6,
    goal: 10,
    growth: 2,
    startLength: 5,
    note: "Four corners. You grow twice as fast.",
    map: [
      "...............",
      "...............",
      "..ccc.....ccc..",
      "..c.........c..",
      "..c.........c..",
      "...............",
      "...............",
      ".....S.........",
      "...............",
      "...............",
      "..c.........c..",
      "..c.........c..",
      "..ccc.....ccc..",
      "...............",
      "...............",
    ],
  },
  {
    speed: 8.3,
    goal: 11,
    growth: 2,
    startLength: 6,
    note: "A pinwheel of walls.",
    map: [
      ".....c.........",
      ".....c.........",
      ".....c.....t...",
      "..t..c.........",
      ".....c.........",
      "..........ccccc",
      "...............",
      "......S........",
      "...............",
      "ccccc..........",
      ".........c.....",
      ".........c..t..",
      "...t.....c.....",
      ".........c.....",
      ".........c.....",
    ],
  },
  {
    speed: 9,
    goal: 12,
    growth: 2,
    startLength: 6,
    note: "Four rooms, four doors.",
    map: [
      "r......c......r",
      ".......c.......",
      "......S........",
      "...t.......t...",
      "...............",
      ".......c.......",
      ".......c.......",
      "cc...ccccc...cc",
      ".......c.......",
      ".......c.......",
      "...............",
      "...t.......t...",
      "...............",
      ".......c.......",
      "r......c......r",
    ],
  },
  {
    speed: 9.7,
    goal: 13,
    growth: 2,
    startLength: 6,
    note: "One long switchback.",
    // The single gap at each closed end matters: without it the corridors are
    // dead ends, and a long snake cannot turn around in them.
    map: [
      "...............",
      "......S........",
      "...............",
      ".ttttttttttt...",
      "...............",
      "...............",
      "...............",
      "...ccccccccccc.",
      "...............",
      "...............",
      "...............",
      ".ttttttttttt...",
      "...............",
      "...............",
      "...............",
    ],
  },
  {
    speed: 10.4,
    goal: 15,
    growth: 3,
    startLength: 6,
    note: "Columns everywhere.",
    map: [
      "...............",
      ".crrc..c..c..c.",
      "......S......r.",
      ".............r.",
      ".c..c..crrc..c.",
      "....r..........",
      "....r..........",
      ".c..c..c..c..c.",
      "..........r....",
      "..........r....",
      ".c..crrc..c..c.",
      ".r.............",
      ".r.............",
      ".c..c..c..crrc.",
      "...............",
    ],
  },
];

export const LEVEL_COUNT = SPECS.length;

/** A fruit is worth this much times the level it grows on. */
export const FRUIT_POINTS = 10;

const KINDS: Record<string, ObstacleKind> = { t: "tree", r: "rock", c: "column" };

function parse(map: string[]) {
  const obstacles: Obstacle[] = [];
  let start: Cell = { x: 5, y: (GRID - 1) / 2 };
  map.forEach((row, y) => {
    [...row].forEach((mark, x) => {
      if (mark === "S") start = { x, y };
      else if (KINDS[mark]) obstacles.push({ x, y, kind: KINDS[mark] });
    });
  });
  return { obstacles, start };
}

const MAX_SPEED = 14;
/** After midnight the day starts over, but only on the maps from here up. */
const HARD_FROM = 3;

/** Levels never run out: past the last map the days repeat, faster each time. */
export function getLevel(number: number): Level {
  const world = (number - 1) % LEVEL_COUNT;
  const beyond = number - LEVEL_COUNT;

  if (beyond <= 0) {
    const { map, ...rest } = SPECS[number - 1];
    return { number, world, ...rest, ...parse(map) };
  }

  const last = SPECS[LEVEL_COUNT - 1];
  const base = SPECS[HARD_FROM + ((beyond - 1) % (LEVEL_COUNT - HARD_FROM))];
  return {
    number,
    world,
    speed: Math.min(MAX_SPEED, last.speed + beyond * 0.4),
    goal: Math.min(20, last.goal + Math.ceil(beyond / 2)),
    growth: last.growth,
    startLength: last.startLength,
    note: "A new day, faster than the last.",
    ...parse(base.map),
  };
}
