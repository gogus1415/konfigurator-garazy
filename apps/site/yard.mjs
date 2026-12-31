// A drawn yard standing in for a customer's photo (no real property on the public page).
// Upright 3:4 like a phone photo; the camera matches the photo tool: eye height 1.6 m, 26 mm lens.
const W = 1200;
const H = 1600;
const HORIZON = 0.47 * H;
const FOCAL = (26 / Math.hypot(36, 24)) * Math.hypot(W, H);

/** Ground point (x to the right, z away from the camera, in metres) → pixels. */
const at = (x, z) => [W / 2 + (FOCAL * x) / z, HORIZON + (FOCAL * 1.6) / z];
const poly = (points, fill) =>
  `<polygon points="${points.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="${fill}"/>`;

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function trees(y, size, step, colors) {
  let s = '';
  for (let x = -60; x < W + 60; x += step * (0.6 + rnd() * 0.8)) {
    const r = size * (0.6 + rnd() * 0.7);
    const c = colors[Math.floor(rnd() * colors.length)];
    for (let i = 0; i < 7; i++)
      s += `<circle cx="${(x + (rnd() - 0.5) * r * 1.3).toFixed(0)}" cy="${(y - r * (0.5 + rnd() * 1.1)).toFixed(0)}" r="${(r * (0.35 + rnd() * 0.3)).toFixed(0)}" fill="${c}"/>`;
  }
  return s;
}

function paving() {
  let s = poly([at(-2.6, 1.6), at(3.6, 1.6), at(3.6, 15), at(-2.6, 15)], '#A9A49C');
  const tones = ['#B4AFA7', '#ADA89F', '#BAB5AD', '#A6A198'];
  for (let z = 1.6, row = 0; z < 15; z += 0.3, row++)
    for (let x = -2.6 + (row % 2) * -0.3; x < 3.6; x += 0.6) {
      const [a, b] = [Math.max(x + 0.012, -2.6), Math.min(x + 0.588, 3.6)];
      if (b > a)
        s += poly(
          [at(a, z + 0.012), at(b, z + 0.012), at(b, z + 0.288), at(a, z + 0.288)],
          tones[Math.floor(rnd() * tones.length)],
        );
    }
  return s;
}

function grass() {
  let s = '';
  for (let i = 0; i < 5200; i++) {
    const z = 1.6 + 22 * rnd() ** 2;
    const [x, y] = at((rnd() - 0.5) * z * 1.6, z);
    const h = 70 / z;
    s += `<path d="M${x.toFixed(0)} ${y.toFixed(0)}l${((rnd() - 0.5) * h * 0.6).toFixed(1)} ${(-h * (0.5 + rnd() * 0.6)).toFixed(1)}" stroke="${rnd() > 0.5 ? '#6F8656' : '#8DA06F'}" stroke-width="${Math.max(1, 9 / z).toFixed(1)}"/>`;
  }
  return s;
}

function fence() {
  const top = (z) => HORIZON + (FOCAL * 0.2) / z;
  const [, ground] = at(0, 24);
  let s = '';
  for (let x = 0; x < W; x += 19)
    s += `<rect x="${x}" y="${top(24).toFixed(0)}" width="13" height="${(ground - top(24) + 6).toFixed(0)}" fill="#7C7469"/>`;
  return s;
}

export const yard = () => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs>
  <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C3D2DE"/><stop offset="1" stop-color="#EEF1F1"/></linearGradient>
  <linearGradient id="lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8A9B70"/><stop offset="1" stop-color="#7A9059"/></linearGradient>
  <filter id="far"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="near"><feGaussianBlur stdDeviation="1.6"/></filter>
</defs>
<rect width="${W}" height="${HORIZON + 60}" fill="url(#sky)"/>
<g filter="url(#far)">${trees(HORIZON + 16, 105, 60, ['#A4B2A2', '#98A896', '#AEBAAC'])}</g>
<g filter="url(#near)">${trees(HORIZON + 40, 120, 95, ['#5F7355', '#6C8060', '#54684D', '#788A68'])}</g>
<rect y="${HORIZON + 30}" width="${W}" height="${H}" fill="url(#lawn)"/>
<rect y="${HORIZON + 4}" width="${W}" height="60" fill="#54684D"/>
${fence()}
${grass()}
${paving()}
</svg>`;
