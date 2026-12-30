import {
  annexesOf,
  recessesOf,
  type Cladding,
  type GarageConfig,
  type MonoSlope,
  type RoofType,
} from '@garage/shared';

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
      ) : type === 'flat' ? (
        <>
          <path d="M34 52V16h52v36z" />
          <path d="M32 16h56" strokeWidth={3} />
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
    const step = { softline: 12, sandwich: 19 }[cladding.profile as string] ?? 6;
    for (let y = 10 + step; y < 48; y += step) lines.push(`M22 ${y}h76`);
  } else {
    const step = { seam: 19, ribs: 15 }[cladding.profile as string] ?? 7;
    for (let x = step === 7 ? 28 : 22 + step; x < 97; x += step) {
      lines.push(`M${x} 10v36`);
      if (step !== 7) lines.push(`M${x + 2.5} 10v36`);
    }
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

/**
 * Front elevation of a whole configuration: roof shape, wall infill, side canopy
 * and the house wall. Used on preset cards, so it stays schematic.
 */
export function ProductDiagram({ config }: { config: GarageConfig }) {
  const canopies = annexesOf(config);
  const leftAnnex = canopies.find((a) => a.side === 'left');
  const rightAnnex = canopies.find((a) => a.side === 'right');
  const leftW = leftAnnex?.width ?? 0;
  const rightW = rightAnnex?.width ?? 0;
  const total = config.width + leftW + rightW;
  const s = Math.min(16, 76 / total);
  const ground = 52;
  const wallH = Math.min(30, config.height * 11);
  const left = 60 - (total * s) / 2;
  const bodyX0 = left + leftW * s;
  const bodyX1 = bodyX0 + config.width * s;
  const top = ground - wallH;
  const roof = config.roof;
  const rise = roof.type === 'gable' ? Math.min(14, config.width * s * 0.27) : 0;
  const tilt = roof.type === 'mono' && (roof.slope === 'left' || roof.slope === 'right') ? 6 : 0;
  // Roof height at x (front view).
  const yAt = (x: number) => {
    if (roof.type === 'gable') {
      const mid = (bodyX0 + bodyX1) / 2;
      return top - rise * (1 - Math.abs(x - mid) / ((bodyX1 - bodyX0) / 2));
    }
    if (tilt) {
      const t = (x - bodyX0) / (bodyX1 - bodyX0);
      return roof.slope === 'right' ? top - tilt * (1 - t) : top - tilt * t;
    }
    return top;
  };
  const x0 = left;
  const x1 = bodyX1 + rightW * s;
  const roofPts = roof.type === 'gable' ? [x0, (bodyX0 + bodyX1) / 2, x1] : [x0, x1];
  const roofPath = `M${roofPts.map((x) => `${x - (x === x0 ? 3 : x === x1 ? -3 : 0)} ${yAt(x)}`).join('L')}`;
  const front = config.house === 'front' ? 'open' : config.walls.front;
  const lines: string[] = [];
  if (front === 'clad') {
    lines.push(
      `M${bodyX0} ${ground}V${yAt(bodyX0)}${roof.type === 'gable' ? `L${(bodyX0 + bodyX1) / 2} ${yAt((bodyX0 + bodyX1) / 2)}` : ''}L${bodyX1} ${yAt(bodyX1)}V${ground}`,
    );
    const gate = config.openings.find((o) => o.wall === 'front' && o.type === 'gate');
    if (gate) {
      const gx = (bodyX0 + bodyX1) / 2 + gate.x * s;
      const gw = (gate.width * s) / 2;
      lines.push(
        `M${gx - gw} ${ground}V${ground - Math.min(wallH - 4, gate.height * 11)}H${gx + gw}V${ground}`,
      );
    }
  } else {
    const posts =
      config.house === 'left' ? [bodyX1] : config.house === 'right' ? [bodyX0] : [bodyX0, bodyX1];
    for (const x of posts) lines.push(`M${x} ${ground}V${yAt(x)}`);
    if (front === 'slats') {
      for (let y = ground - 4; y > top + 2; y -= 4) lines.push(`M${bodyX0} ${y}H${bodyX1}`);
    }
  }
  // A recess at the front: the edge where the wall steps back.
  for (const r of recessesOf(config)) {
    if (!r.corner.startsWith('front')) continue;
    const x = r.corner === 'frontLeft' ? bodyX0 + r.width * s : bodyX1 - r.width * s;
    lines.push(`M${x} ${ground}V${yAt(x)}`);
  }
  for (const annex of [leftAnnex, rightAnnex]) {
    if (!annex) continue;
    const xo = annex.side === 'right' ? x1 - 1.5 : x0 + 1.5;
    lines.push(`M${xo} ${ground}V${yAt(xo)}`);
    if (annex.front === 'slats' || annex.front === 'clad') {
      const a = annex.side === 'right' ? bodyX1 : xo;
      const b = annex.side === 'right' ? xo : bodyX0;
      const step = annex.front === 'slats' ? 4 : 0;
      if (step) for (let y = ground - 4; y > yAt(xo) + 2; y -= step) lines.push(`M${a} ${y}H${b}`);
      else lines.push(`M${a} ${ground}V${yAt(a)}M${b} ${ground}V${yAt(b)}`);
    }
  }
  const house =
    config.house === 'left'
      ? `M${bodyX0 - 4} ${ground}V${top - 16}H${bodyX0}V${ground}`
      : config.house === 'right'
        ? `M${bodyX1 + 4} ${ground}V${top - 16}H${bodyX1}V${ground}`
        : null;
  return (
    <svg {...common}>
      <path d={`M8 ${ground}H112`} opacity={0.5} />
      {house && <path d={house} strokeDasharray="2 2" />}
      {config.house === 'back' && (
        <path
          d={`M${bodyX0 - 8} ${ground}V${top - 16}H${bodyX1 + 8}V${ground}`}
          strokeDasharray="2 2"
        />
      )}
      <path d={roofPath} strokeWidth={2} />
      {lines.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
