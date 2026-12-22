import { useEffect, useState, type RefObject } from "react";
import { inMenu, type Game } from "../game/game";
import { DOWN, LEFT, RIGHT, UP, type Dir } from "../game/grid";

/** Physical key positions, so WASD works on any keyboard layout. */
const KEYS: Record<string, Dir> = {
  ArrowUp: UP,
  KeyW: UP,
  ArrowRight: RIGHT,
  KeyD: RIGHT,
  ArrowDown: DOWN,
  KeyS: DOWN,
  ArrowLeft: LEFT,
  KeyA: LEFT,
};

/** Pixels a finger travels before it counts as a swipe. */
const SWIPE = 22;

const onControl = (target: EventTarget | null) =>
  target instanceof Element && target.closest("button, a, [data-control]") !== null;

/** Keyboard, swipes, and pausing when the player looks away. */
export function useControls(game: Game, area: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { phase, startLevel } = game.snapshot();
      const dir = KEYS[e.code];

      if (dir !== undefined) {
        e.preventDefault();
        if (!inMenu(phase)) game.turn(dir);
        else if (!e.repeat && (dir === LEFT || dir === RIGHT)) game.select(startLevel + (dir === RIGHT ? 1 : -1));
        return;
      }

      switch (e.code) {
        case "Space":
        case "Enter":
          // A focused button already does its own thing with these keys. The
          // exception is Enter on a chosen level, which should start it.
          if (
            onControl(e.target) &&
            (inMenu(phase) || phase === "paused") &&
            !(e.code === "Enter" && (e.target as Element).matches('[aria-checked="true"]'))
          ) {
            return;
          }
          e.preventDefault();
          if (e.repeat) return;
          if (inMenu(phase)) game.play();
          else if (phase === "ready") game.go();
          else if (phase === "paused") game.resume();
          else if (e.code === "Space") game.pause();
          return;
        case "Escape":
        case "KeyP":
          if (e.repeat) return;
          if (phase === "paused") game.resume();
          else game.pause();
          return;
        case "KeyM":
          if (!e.repeat) game.toggleSound();
      }
    };

    const onBlur = () => {
      if (game.snapshot().phase === "playing") game.pause();
    };
    const onHide = () => {
      if (document.hidden) onBlur();
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [game]);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let finger: { id: number; x: number; y: number; moved: boolean } | null = null;

    const down = (e: PointerEvent) => {
      if (onControl(e.target)) return;
      finger = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    };
    const move = (e: PointerEvent) => {
      if (!finger || e.pointerId !== finger.id) return;
      const dx = e.clientX - finger.x;
      const dy = e.clientY - finger.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      game.turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP);
      // Start measuring again from here, so one long drag can make many turns.
      finger = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: true };
    };
    const up = (e: PointerEvent) => {
      if (finger?.id !== e.pointerId) return;
      if (!finger.moved && game.snapshot().phase === "ready") game.go();
      finger = null;
    };
    const cancel = () => (finger = null);

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
    };
  }, [game, area]);
}

/** True on touch devices, or as soon as someone touches a hybrid's screen. */
export function useTouch() {
  const [touch, setTouch] = useState(() => window.matchMedia("(hover: none) and (pointer: coarse)").matches);
  useEffect(() => {
    if (touch) return;
    const seen = (e: PointerEvent) => {
      if (e.pointerType === "touch") setTouch(true);
    };
    window.addEventListener("pointerdown", seen);
    return () => window.removeEventListener("pointerdown", seen);
  }, [touch]);
  return touch;
}
