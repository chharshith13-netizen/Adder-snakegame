import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { Game, inMenu, type Snapshot } from "./game/game";
import { WORLDS } from "./game/worlds";
import { Hud } from "./ui/Hud";
import { Menu, points } from "./ui/Menu";
import { Pad } from "./ui/Pad";
import { PausePanel, ReadyCard, ScorePops } from "./ui/Panels";
import { IconButton, PauseIcon, SoundIcon } from "./ui/controls";
import { useControls, useTouch } from "./ui/useControls";

export default function App() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    let created: Game;
    try {
      created = new Game(canvas.current!);
    } catch (error) {
      console.error(error);
      setUnsupported(true);
      return;
    }
    setGame(created);
    if (import.meta.env.DEV) Object.assign(window, { adder: created });
    return () => {
      setGame(null);
      created.dispose();
    };
  }, []);

  return (
    <main ref={root} className="fixed inset-0 touch-none overflow-hidden select-none">
      <div ref={canvas} className="absolute inset-0" />
      {game && <Screens game={game} root={root} />}
      {unsupported && (
        <div className="absolute inset-0 grid place-items-center p-8">
          <p className="max-w-md text-xl leading-snug">
            Adder is drawn in 3D, and WebGL is turned off in this browser. Turn on hardware acceleration in its settings,
            or open this page in another browser.
          </p>
        </div>
      )}
    </main>
  );
}

function Screens({ game, root }: { game: Game; root: RefObject<HTMLElement | null> }) {
  const state = useSyncExternalStore(game.subscribe, game.snapshot);
  const touch = useTouch();
  const slot = useRef<HTMLDivElement>(null);
  const menu = inMenu(state.phase);
  const world = WORLDS[state.world];

  useControls(game, root);

  // Keep the camera framed on the slot, whatever the layout does.
  useLayoutEffect(() => {
    const view = root.current!;
    const box = slot.current!;
    const measure = () => {
      const r = box.getBoundingClientRect();
      game.frameTo(view.clientWidth, view.clientHeight, { x: r.left, y: r.top, w: r.width, h: r.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    observer.observe(box);
    return () => observer.disconnect();
  }, [game, root, menu, touch, state.phase]);

  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("--sea", world.sea);
    style.setProperty("--ink", world.ink);
    style.setProperty("--mark", world.snake);
    style.setProperty("--board", world.boardA);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", world.sea);
  }, [world]);

  return (
    <>
      <div className="layout" data-view={menu ? "menu" : "play"} data-touch={touch || undefined}>
        <div ref={slot} className="slot pointer-events-none grid items-end justify-items-center">
          {state.phase === "ready" && <ReadyCard state={state} touch={touch} />}
        </div>

        {menu ? <Menu game={game} state={state} touch={touch} /> : <Hud state={state} />}

        <div className="at-corner flex self-start justify-self-end">
          <IconButton
            label={state.muted ? "Turn sound on" : "Turn sound off"}
            onClick={(e) => {
              game.toggleSound();
              e.currentTarget.blur();
            }}
          >
            <SoundIcon muted={state.muted} />
          </IconButton>
          {!menu && (
            <IconButton
              label="Pause"
              disabled={state.phase !== "playing" && state.phase !== "ready"}
              className="-mr-2 disabled:opacity-35"
              onClick={() => game.pause()}
            >
              <PauseIcon />
            </IconButton>
          )}
        </div>

        {!menu && touch && <Pad onTurn={(dir) => game.turn(dir)} azimuth={world.azimuth} />}
      </div>

      <ScorePops game={game} />
      {state.phase === "paused" && <PausePanel game={game} />}
      <p className="sr-only" role="status">
        {announce(state)}
      </p>
    </>
  );
}

/** What a screen reader hears as the game moves on. */
function announce({ phase, level, world, score }: Snapshot) {
  if (phase === "ready") return `Level ${level}, ${WORLDS[world].name}. Press an arrow key to go.`;
  if (phase === "over") return `Game over. ${points(score)} points.`;
  if (phase === "paused") return "Paused.";
  return "";
}
