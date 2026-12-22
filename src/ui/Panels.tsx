import { useEffect, useRef, useState } from "react";
import type { Game, Pop, Snapshot } from "../game/game";
import { getLevel } from "../game/levels";
import { WORLDS } from "../game/worlds";
import { cn } from "../utils/cn";
import { FacetButton } from "./controls";

/** Names the level and waits. Nothing moves until the player does. */
export function ReadyCard({ state, touch }: { state: Snapshot; touch: boolean }) {
  return (
    <div
      key={state.level}
      className="cut rise pointer-events-none max-w-88 bg-ink px-7 py-4 text-center text-sea short:px-5 short:py-3"
      style={{ animationDelay: "0.35s" }}
    >
      <p className="text-2xl leading-tight sm:text-3xl short:text-xl">
        <span className="font-semibold">Level {state.level},</span> {WORLDS[state.world].name.toLowerCase()}
      </p>
      <p className="mt-1 text-base leading-snug text-balance sm:text-lg short:text-base">
        {getLevel(state.level).note}
        <br />
        Eat {state.goal} fruit to move on.
      </p>
      <p className="mt-2 text-base leading-snug font-semibold sm:text-lg short:text-base">
        {touch ? "Swipe or tap to go" : "Press an arrow key to go"}
      </p>
    </div>
  );
}

export function PausePanel({ game }: { game: Game }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => panel.current?.querySelector("button")?.focus({ preventScroll: true }), []);

  return (
    <div className="absolute inset-0 grid place-items-center bg-sea/55 p-6">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="paused"
        className="cut rise flex w-full max-w-xs flex-col gap-4 bg-ink p-8 text-sea"
      >
        <h2 id="paused" className="text-4xl leading-none font-semibold">
          Paused
        </h2>
        <FacetButton onInk onClick={() => game.resume()}>
          Resume
        </FacetButton>
        <button
          type="button"
          className="py-1 text-lg underline decoration-2 underline-offset-4 outline-sea hover:no-underline"
          onClick={() => game.quit()}
        >
          Quit to menu
        </button>
      </div>
    </div>
  );
}

/** Points that float up from whatever was just eaten. */
export function ScorePops({ game }: { game: Game }) {
  const [pops, setPops] = useState<Pop[]>([]);
  useEffect(() => game.onPop((pop) => setPops((all) => [...all.slice(-5), pop])), [game]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {pops.map((p) => (
        <span
          key={p.id}
          className={cn("pop font-bold text-mark tabular-nums", p.big ? "text-5xl" : "text-3xl")}
          style={{ left: p.x, top: p.y }}
          onAnimationEnd={() => setPops((all) => all.filter((q) => q.id !== p.id))}
        >
          {p.text}
        </span>
      ))}
    </div>
  );
}
