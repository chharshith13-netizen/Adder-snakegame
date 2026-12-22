/** Ink tones by how far each facet is turned from the light. */
const TONES = ["var(--ink-4)", "var(--ink-3)", "var(--ink-2)", "var(--ink)"];

type Facet = [tone: number, points: string];

const D: Facet[] = [
  [0, "0,0 28,0 23,16 17,16"],
  [1, "28,0 50,20 33,26 23,16"],
  [2, "50,20 50,40 33,34 33,26"],
  [3, "50,40 28,60 23,44 33,34"],
  [2, "28,60 0,60 17,44 23,44"],
  [3, "0,0 17,16 17,44 0,60"],
];

/** Each letter is folded from a handful of flat pieces, 60 units tall. */
const LETTERS: { x: number; facets: Facet[] }[] = [
  {
    x: 0,
    facets: [
      [3, "0,60 21,0 29,22 17,60"],
      [0, "21,0 37,0 29,22"],
      [1, "37,0 58,60 41,60 29,22"],
      [2, "23.9,38 34.1,38 37.6,49 20.4,49"],
    ],
  },
  { x: 66, facets: D },
  { x: 124, facets: D },
  {
    x: 182,
    facets: [
      [0, "0,0 43,0 37,16 17,16"],
      [1, "17,22 35,22 30,38 17,38"],
      [2, "17,44 37,44 43,60 0,60"],
      [3, "0,0 17,16 17,44 0,60"],
    ],
  },
  {
    x: 233,
    facets: [
      [0, "0,0 30,0 25,15 17,15"],
      [1, "30,0 48,14 31,20 25,15"],
      [2, "48,14 48,27 32,40 17,40 17,25 25,25 31,20"],
      [1, "17,40 32,40 51,60 31,60"],
      [3, "0,0 17,15 17,60 0,60"],
    ],
  },
];

export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 284 60" className={className} role="img" aria-label="Adder">
      {LETTERS.map((letter) => (
        <g key={letter.x} transform={`translate(${letter.x} 0)`}>
          {letter.facets.map(([tone, points]) => (
            <polygon
              key={points}
              points={points}
              fill={TONES[tone]}
              stroke={TONES[tone]}
              strokeWidth={0.4}
              strokeLinejoin="round"
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
