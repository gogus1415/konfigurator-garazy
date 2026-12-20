import type { Cladding, MonoSlope, RoofType } from '@garage/shared';

const common = {
  className: 'diagram',
  viewBox: '0 0 120 56',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinejoin: 'round' as const,
  strokeLinecap: 'round' as const,
  'aria-hidden': true,
};

/** Front elevation of the roof type. */
export function RoofDiagram({ type }: { type: RoofType }) {
  return (
    <svg {...common}>
      {type === 'gable' ? (
        <>
          <path d="M34 52V26L60 10l26 16v26z" />
          <path d="M30 28 60 8l30 20" />
          <path d="M50 52V36h20v16" />
        </>
      ) : (
        <>
          <path d="M34 52V18l52 12v22z" />
          <path d="M30 16l60 14" />
          <path d="M50 52V36h20v16" />
        </>
      )}
    </svg>
  );
}

/** Plan view with an arrow showing where the mono-pitch roof drains. */
export function SlopeDiagram({ slope }: { slope: MonoSlope }) {
  const arrows: Record<MonoSlope, string> = {
    back: 'M60 40V14m-6 6 6-6 6 6',
    front: 'M60 14v26m-6-6 6 6 6-6',
    left: 'M74 28H46m6-6-6 6 6 6',
    right: 'M46 28h28m-6-6 6 6-6 6',
  };
  return (
    <svg {...common}>
      <rect x="40" y="8" width="40" height="40" rx="2" />
      <path d="M48 48h24" strokeWidth={3} />
      <path d={arrows[slope]} />
    </svg>
  );
}

export function CladdingDiagram({ cladding }: { cladding: Cladding }) {
  const lines: string[] = [];
  if (cladding.profile === 'tile') {
    for (let y = 14; y <= 46; y += 10) {
      let d = `M22 ${y}`;
      for (let x = 22; x < 98; x += 12) d += ` q6 6 12 0`;
      lines.push(d);
    }
  } else if (cladding.orientation === 'horizontal') {
    const step = cladding.profile === 'softline' ? 12 : 6;
    for (let y = 10 + step; y < 48; y += step) lines.push(`M22 ${y}h76`);
  } else {
    for (let x = 28; x < 98; x += 7) lines.push(`M${x} 10v36`);
  }
  return (
    <svg {...common}>
      <rect x="22" y="8" width="76" height="40" rx="2" />
      {lines.map((d) => (
        <path key={d} d={d} strokeWidth={1} opacity={0.75} />
      ))}
    </svg>
  );
}
