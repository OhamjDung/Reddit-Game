// One palette per day, cycling. Warm paper backgrounds, a single accent for operator tiles.
export const PALETTES = [
  { name: 'Sage',     bg: '#f4f3ef', tile: '#e9e5db', op: '#dbe6df', accent: '#2f6f5e' },
  { name: 'Clay',     bg: '#f6f1ea', tile: '#ece3d6', op: '#f1dbd0', accent: '#b5523b' },
  { name: 'Slate',    bg: '#f1f2f1', tile: '#e4e5e1', op: '#d9e1ea', accent: '#3b5c7a' },
  { name: 'Ochre',    bg: '#f6f2e6', tile: '#ece5d2', op: '#efe0bd', accent: '#8a5a2b' },
  { name: 'Heather',  bg: '#f4f1f2', tile: '#e8e2e3', op: '#e3d9ea', accent: '#6a4f8a' },
  { name: 'Rosehip',  bg: '#f6f0ee', tile: '#ece1de', op: '#f0d6dc', accent: '#a8455a' },
  { name: 'Moss',     bg: '#f2f3ec', tile: '#e5e6d8', op: '#dfe6cc', accent: '#4d6a2f' },
];
export function paletteFor(i) { return PALETTES[((i % PALETTES.length) + PALETTES.length) % PALETTES.length]; }
export function applyPalette(p) {
  const s = document.documentElement.style;
  s.setProperty('--bg', p.bg); s.setProperty('--tile', p.tile); s.setProperty('--tile-op', p.op); s.setProperty('--accent', p.accent);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', p.bg);
}
