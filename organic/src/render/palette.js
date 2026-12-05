// Daily palettes. Flat, two-tone, warm-paper family (see Cact-Us / Nessential).
// Each day picks one by day index. Tree uses bark -> amber -> red as load rises.
// Slime mold keeps the strand colour. Both kinds glow orange-to-red under load (draw.js glowColor).
const P = (name, bg, ground, bark, strand, halo, boulder, accent) => ({ name, bg, ground, bark, strand, halo, boulder, accent,
  ink: '#1c1b19', muted: '#8b877f', amber: '#e8a33a', red: '#d8432b' });
export const PALETTES = [
  P('Linen',     '#f4f3ef', '#d9d3c4', '#7a5a43', '#e0b84a', '#ef5b3a', '#9a968c', '#2f6f5e'),
  P('Sage',      '#eef1ea', '#cdd5c3', '#6b5545', '#c9a43c', '#e2557e', '#8f948a', '#3d6b4f'),
  P('Peach',     '#f8efe8', '#e5d2c4', '#7b4f3c', '#e3a33b', '#f06a2a', '#a39a92', '#b5523b'),
  P('Mist',      '#edf0f3', '#cfd6de', '#5f5049', '#d9b64e', '#d9467a', '#8d939a', '#3b5c7a'),
  P('Sand',      '#f6f1e4', '#e2d6b8', '#6e4c35', '#cf9a35', '#ee4f3b', '#a29c8d', '#8a5a2b'),
  P('Lilac',     '#f1eef4', '#d8d1e0', '#665060', '#d6a94a', '#c8478f', '#958f99', '#6a4f8a'),
  P('Mint',      '#ecf4f0', '#c9ddd3', '#5d5446', '#cbb04a', '#f2603a', '#8d9690', '#2f7a6a'),
  P('Clay',      '#f5ece6', '#e0cbbd', '#704634', '#d79a3e', '#e04d63', '#a0958e', '#a3462e'),
  P('Slate',     '#eceef0', '#cdd1d6', '#584b44', '#c8a64b', '#ea5a2e', '#888d93', '#44546a'),
  P('Butter',    '#f7f3e3', '#e6dcb6', '#6f533b', '#d3a13b', '#d6447f', '#a19d8e', '#7a6a2b'),
  P('Rose',      '#f6eef0', '#e4d0d4', '#6d4c4f', '#d9a148', '#f0663f', '#9d9396', '#a8455a'),
  P('Fern',      '#edf1e8', '#cfd8c2', '#5c4a3a', '#c4a945', '#df4f6c', '#8b9285', '#4d6a2f'),
  P('Dune',      '#f5efe7', '#ddd0bf', '#74513c', '#d4a447', '#ed5534', '#9f968c', '#9a6a3a'),
  P('Harbor',    '#ecf1f3', '#cad7dc', '#5a4b45', '#cfae4d', '#cf4a86', '#89939a', '#2f6680'),
];
export function paletteFor(i) { return PALETTES[((i % PALETTES.length) + PALETTES.length) % PALETTES.length]; }

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const toHex = (c) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export function mix(a, b, u) { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * u)); }
export function shade(c, k) { return mix(c, '#000000', k); }
export function tint(c, k) { return mix(c, '#ffffff', k); }
export function rgba(c, a) { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; }

// Tree stress colour: bark until ~35% load, then toward amber, then red at the limit.
export function treeRamp(pal, u) {
  if (u < 0.35) return pal.bark;
  if (u < 0.75) return mix(pal.bark, pal.amber, (u - 0.35) / 0.4);
  return mix(pal.amber, pal.red, Math.min(1, (u - 0.75) / 0.25));
}
