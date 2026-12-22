/** The island is a square board, GRID x GRID cells. */
export const GRID = 15;

export interface Cell {
  x: number;
  y: number;
}

/** Clockwise from up, so the opposite direction is always two steps away. */
export type Dir = 0 | 1 | 2 | 3;
export const UP: Dir = 0;
export const RIGHT: Dir = 1;
export const DOWN: Dir = 2;
export const LEFT: Dir = 3;

export const STEPS: readonly Readonly<Cell>[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export const opposite = (dir: Dir): Dir => ((dir + 2) % 4) as Dir;

export const moved = (cell: Cell, dir: Dir): Cell => ({
  x: cell.x + STEPS[dir].x,
  y: cell.y + STEPS[dir].y,
});

export const sameCell = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

export const inBounds = (c: Cell) => c.x >= 0 && c.y >= 0 && c.x < GRID && c.y < GRID;

export const cellKey = (c: Cell) => c.y * GRID + c.x;

/** Grid coordinate to world units, with the board centred on the origin. */
export const toWorld = (n: number) => n - (GRID - 1) / 2;
