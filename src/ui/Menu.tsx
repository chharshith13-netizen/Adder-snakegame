import { useEffect, useRef } from "react";
import type { Cause } from "../game/engine";
import type { Game, Snapshot } from "../game/game";
import { LevelPicker } from "./LevelPicker";
import { Wordmark } from "./Wordmark";
import { FacetButton } from "./controls";

const ENDINGS: Record<Cause, string> = {
  edge: "You ran off the edge.",
  self: "You bit your own tail.",
  tree: "You ran into a tree.",
  rock: "You hit a rock.",
  column: "You hit a stone column.",
};

export const points = (n: number) => n.toLocaleString("en-US");

/** The title and the results share one layout, so playing again is one press away. */
export function Menu({ game, state, touch }: { game: Game; state: Snapshot; touch: boolean }) {
  const over = state.phase === "over";
  const again = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (over) again.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [over]);

  return (
    <>
      <header key={state.phase} className="at-intro rise">
        {over ? <Results state={state} /> : <Title best={state.best} />}
      </header>
      <section ref={again} className="at-actions flex flex-col gap-4 sm:gap-5" aria-label="Play">
        <FacetButton className="w-full sm:w-auto sm:min-w-52 sm:self-start" onClick={() => game.play()}>
          {over ? "Play again" : "Play"}
        </FacetButton>
        <LevelPicker value={state.startLevel} onChange={(level) => game.select(level)} />
        <p className="text-base leading-snug short:hidden">
          {touch ? "Swipe anywhere to steer, or use the pad." : "Arrow keys or WASD to steer, Space to pause."}
        </p>
      </section>
    </>
  );
}

function Title({ best }: { best: number }) {
  return (
    <>
      <h1>
        <Wordmark className="h-auto w-full max-w-60 sm:max-w-md short:max-w-52" />
      </h1>
      <p className="mt-3 max-w-md text-lg leading-snug text-balance sm:mt-5 sm:text-xl short:mt-2 short:text-base">
        Eat the fruit, grow longer, and stay on the island. Every level is a later hour of the day, and a faster one.
      </p>
      {best > 0 && (
        <p className="mt-2 text-lg leading-snug sm:text-xl short:text-base">
          Your best is <span className="font-semibold">{points(best)}</span>.
        </p>
      )}
    </>
  );
}

function Results({ state }: { state: Snapshot }) {
  return (
    <>
      <h1 className="text-xl leading-tight font-medium sm:text-2xl short:text-lg">
        {state.cause ? ENDINGS[state.cause] : "Game over."}
      </h1>
      <p className="mt-2 text-7xl leading-[0.85] font-semibold tracking-tight tabular-nums sm:mt-4 sm:text-9xl short:mt-1 short:text-6xl">
        {points(state.score)}
        <span className="sr-only"> points</span>
      </p>
      <p className="mt-2 text-lg leading-snug sm:mt-5 sm:text-xl short:mt-1 short:text-base">
        {state.newBest && <span className="font-semibold">A new best. </span>}
        {!state.newBest && state.best > 0 && (
          <>
            Your best is <span className="font-semibold">{points(state.best)}</span>.{" "}
          </>
        )}
        You reached level {state.level}.
      </p>
    </>
  );
}
