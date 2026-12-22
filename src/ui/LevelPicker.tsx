import { useEffect, useRef } from "react";
import { GRID } from "../game/grid";
import { FRUIT_POINTS, LEVEL_COUNT, getLevel } from "../game/levels";
import { WORLDS } from "../game/worlds";
import { cn } from "../utils/cn";

const LEVELS = Array.from({ length: LEVEL_COUNT }, (_, i) => getLevel(i + 1));
const MARGIN = 2.5;
const SIZE = GRID + MARGIN * 2;

/** Eight tiny maps, one per level, in that level's own colours. */
export function LevelPicker({ value, onChange }: { value: number; onChange: (level: number) => void }) {
  const group = useRef<HTMLDivElement>(null);

  // Arrow keys change the choice from anywhere, so keep focus on the chosen one.
  useEffect(() => {
    if (!group.current?.contains(document.activeElement)) return;
    group.current.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [value]);

  const chosen = LEVELS[value - 1];

  return (
    <div>
      <p id="start-at" className="mb-2 text-base leading-tight sm:text-lg">
        Start at level {value}, <span className="font-semibold">{WORLDS[chosen.world].name.toLowerCase()}</span>.{" "}
        <span className="short:hidden">{FRUIT_POINTS * value} points a fruit.</span>
      </p>
      <div
        ref={group}
        role="radiogroup"
        aria-labelledby="start-at"
        className="grid max-w-md grid-cols-8 gap-1.5 sm:gap-2"
      >
        {LEVELS.map((level) => {
          const world = WORLDS[level.world];
          const on = level.number === value;
          return (
            <button
              key={level.number}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`Level ${level.number}, ${world.name}`}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(level.number)}
              className={cn(
                "relative aspect-square outline-solid",
                on
                  ? "z-10 outline-4 outline-ink focus-visible:outline-6"
                  : "outline-1 outline-ink/35 hover:outline-3 hover:outline-ink",
              )}
              style={{ outlineOffset: 0 }}
            >
              <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="block size-full" shapeRendering="crispEdges" aria-hidden="true">
                <rect width={SIZE} height={SIZE} fill={world.sea} />
                <rect x={MARGIN} y={MARGIN} width={GRID} height={GRID} fill={world.boardA} />
                {level.obstacles.map((o) => (
                  <rect
                    key={`${o.x}-${o.y}`}
                    x={MARGIN + o.x}
                    y={MARGIN + o.y}
                    width={1}
                    height={1}
                    fill={world[o.kind]}
                  />
                ))}
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
