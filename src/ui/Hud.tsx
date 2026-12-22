import type { Snapshot } from "../game/game";
import { WORLDS } from "../game/worlds";
import { cn } from "../utils/cn";
import { points } from "./Menu";

export function Hud({ state }: { state: Snapshot }) {
  const long = state.score >= 10000;
  return (
    <>
      <div className="at-score pointer-events-none">
        <p
          className={cn(
            long ? "text-5xl sm:text-7xl" : "text-6xl sm:text-8xl",
            "leading-[0.8] font-semibold tracking-tight tabular-nums short:text-5xl short:leading-[0.8]",
          )}
        >
          <span className="sr-only">Score </span>
          {points(state.score)}
        </p>
        {state.best > 0 && (
          <p className="mt-2 text-base leading-tight sm:mt-3 sm:text-lg short:text-base">Best {points(state.best)}</p>
        )}
      </div>

      <div className="at-level pointer-events-none flex items-center justify-between gap-4 wide:block">
        <p className="text-lg leading-tight wide:text-2xl short:text-lg">
          <span className="font-semibold">Level {state.level}</span>{" "}
          <span className="wide:block">{WORLDS[state.world].name}</span>
        </p>
        <Progress eaten={state.eaten} goal={state.goal} />
      </div>
    </>
  );
}

/** One diamond per fruit, like the markings down the snake's back. */
function Progress({ eaten, goal }: { eaten: number; goal: number }) {
  return (
    <svg
      viewBox={`0 0 ${goal * 11} 16`}
      className="h-4 max-w-full shrink overflow-visible wide:mt-3"
      style={{ width: goal * 11 }}
      role="img"
      aria-label={`${eaten} of ${goal} fruit eaten`}
    >
      {Array.from({ length: goal }, (_, i) => (
        <g key={i} transform={`translate(${i * 11 + 5.5} 8)`} opacity={i < eaten ? 1 : 0.28}>
          <polygon points="0,-7.5 -5,0 0,7.5" fill="var(--ink)" />
          <polygon points="0,-7.5 5,0 0,7.5" fill={i < eaten ? "var(--ink-3)" : "var(--ink)"} />
        </g>
      ))}
    </svg>
  );
}
