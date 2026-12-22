import { useRef, useState, type PointerEvent } from "react";
import { DOWN, LEFT, RIGHT, STEPS, UP, type Dir } from "../game/grid";

/** A cut gem seen from above: one big facet per direction, small ones between. */
const FACES: { dir: Dir; points: string; arrow: string }[] = [
  { dir: UP, points: "34,2 166,2 130,70 70,70", arrow: "100,22 116,44 84,44" },
  { dir: RIGHT, points: "198,34 198,166 130,130 130,70", arrow: "178,100 156,116 156,84" },
  { dir: DOWN, points: "166,198 34,198 70,130 130,130", arrow: "100,178 84,156 116,156" },
  { dir: LEFT, points: "2,166 2,34 70,70 70,130", arrow: "22,100 44,84 44,116" },
];
const CORNERS = [
  { x: 1, y: -1, points: "166,2 198,34 130,70" },
  { x: 1, y: 1, points: "198,166 166,198 130,130" },
  { x: -1, y: 1, points: "34,198 2,166 70,130" },
  { x: -1, y: -1, points: "2,34 34,2 70,70" },
];

/** Thumb control for touch screens. Slide between directions without lifting. */
export function Pad({ onTurn, azimuth }: { onTurn: (dir: Dir) => void; azimuth: number }) {
  const [held, setHeld] = useState<Dir | null>(null);
  const last = useRef<Dir | null>(null);

  const read = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (box.left + box.width / 2);
    const dy = e.clientY - (box.top + box.height / 2);
    if (Math.hypot(dx, dy) < box.width * 0.1) return;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP;
    if (dir === last.current) return;
    last.current = dir;
    setHeld(dir);
    onTurn(dir);
  };

  const release = () => {
    last.current = null;
    setHeld(null);
  };

  // Shade the facets from the same direction as the sun on the island.
  const light = (azimuth * Math.PI) / 180;
  const tone = (x: number, y: number) => {
    const lit = (x * Math.sin(light) - y * Math.cos(light)) / Math.hypot(x, y);
    return `color-mix(in oklab, var(--ink) ${Math.round(80 - lit * 16)}%, var(--sea))`;
  };

  const lean = held === null ? { x: 0, y: 0 } : STEPS[held];

  return (
    <svg
      data-control
      aria-hidden="true"
      viewBox="0 0 200 200"
      className="at-pad size-(--pad) touch-none justify-self-center transition-transform duration-100 wide:justify-self-end"
      style={{ transform: `perspective(500px) rotateX(${-lean.y * 14}deg) rotateY(${lean.x * 14}deg)` }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = null;
        read(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) read(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {CORNERS.map((c) => (
        <polygon key={c.points} points={c.points} fill={tone(c.x, c.y)} />
      ))}
      {FACES.map((f) => (
        <g key={f.dir}>
          <polygon points={f.points} fill={held === f.dir ? "var(--ink)" : tone(STEPS[f.dir].x, STEPS[f.dir].y)} />
          <polygon points={f.arrow} fill="var(--sea)" />
        </g>
      ))}
      <polygon points="70,70 130,70 130,130 70,130" fill="var(--ink-4)" />
    </svg>
  );
}
