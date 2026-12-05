// Scenes for the slime mold: what the web grows from and what it has to hold the stone over.
// A scene gives:
//   terrain  solid boxes {x0,y0,x1,y1} (ground, cliffs, a wall, a ceiling); the stone may not touch them
//   inside   where web joints may be placed
//   anchors  points on terrain surfaces the web can grip, each with `into` = unit direction into the rock
//   seat     where the stone rests; sources are spread round the bottom of the stone
//   view     the part of the world the camera should show besides the web itself
// World units: the stone is about 2.3 across; y points up.
export const SCENES = ['mound', 'bridge', 'tower', 'ledge', 'cradle'];
export const SCENE_LABEL = { mound: 'Mound', bridge: 'Bridge', tower: 'Tower', ledge: 'Ledge', cradle: 'Hanging cradle' };
export const SCENE_BLURB = {
  mound: 'a slime-mold mound',
  bridge: 'a slime-mold bridge over a chasm',
  tower: 'a slime-mold tower',
  ledge: 'a slime mold growing off a wall',
  cradle: 'a slime-mold net hanging from a beam',
};
const BIG = 1e3;

// Size settings per scene, with the dev panel's plain names. Each daily level varies these a little by seed.
export const SCENE_SIZES = {
  mound: { width: 8.4, height: 9 },
  tower: { width: 4.4, height: 12 },
  bridge: { gap: 7.2, depth: 4.4 },
  ledge: { reach: 5.8, lift: 5.8 },
  cradle: { spread: 4.2, hang: 5.4 },
};

// Ground scenes spread their weight over many grip points, so the mold keeps more paths there than on a
// bridge or ledge, which push everything into one or two rock faces. This evens out the branch count.
export const SCENE_FOCUS = { mound: 0.035, tower: 0.045, cradle: 0.025, bridge: -0.02, ledge: -0.015 };

export function makeScene(kind, rng, P) {
  const R = P.boulderR; const S = { ...SCENE_SIZES[kind] || SCENE_SIZES.mound, ...(P.size || {}) };
  const j = (v, k = 0.08) => v * (1 + rng.range(-k, k)); // a little variety per seed
  const sp = P.spacing;
  if (kind === 'bridge') {
    const G = j(S.gap), D = j(S.depth, 0.15), half = G / 2;
    const cx = rng.range(-G * 0.14, G * 0.14), top = 0.7;
    const sag = rng.range(0.6, 1.0);
    const bottom = (x) => { const u = Math.min(1, Math.abs(x) / half); return -(D * Math.pow(1 - u * u, sag)) - 0.2; };
    const seat = { x: cx, y: top + R * 0.62 };
    return {
      kind, R, seat,
      terrain: [{ x0: -BIG, x1: -half, y0: -BIG, y1: 0 }, { x0: half, x1: BIG, y0: -BIG, y1: 0 }],
      box: { x0: -half - 1.3, x1: half + 1.3, y0: -D - 0.6, y1: top + R * 1.2 },
      inside: (x, y) => Math.abs(x) <= half + 1.2 && y <= top + (Math.abs(x - cx) < R * 1.4 ? R * 0.55 : 0) && y >= (Math.abs(x) < half ? bottom(x) : 0.15),
      anchors: [
        ...line(-half - 1.1, 0, -half - 0.1, 0, sp * 1.1, { x: 0, y: -1 }),
        ...line(-half, -0.35, -half, -D * 0.95, sp * 1.1, { x: -1, y: 0 }),
        ...line(half + 0.1, 0, half + 1.1, 0, sp * 1.1, { x: 0, y: -1 }),
        ...line(half, -0.35, half, -D * 0.95, sp * 1.1, { x: 1, y: 0 }),
      ],
      view: { x0: -half - 1.4, x1: half + 1.4, y0: -D - 1.6, y1: seat.y + R + 0.3 },
      viewBand: 0.02,
    };
  }
  if (kind === 'ledge') {
    const reach = j(S.reach), sy = j(S.lift), wallTop = sy + R + rng.range(1.2, 2.6);
    const seat = { x: reach, y: sy };
    // a wedge from the wall face out to under the stone: tall at the wall, thin under the stone
    const lo0 = Math.max(0.9, sy - rng.range(3.6, 4.6)), hi0 = Math.min(wallTop - 0.2, sy + rng.range(0.6, 1.6));
    const lo1 = sy - R - 0.9, hi1 = sy - R * 0.2;
    const lerp = (a, b, u) => a + (b - a) * u;
    return {
      kind, R, seat,
      terrain: [{ x0: -BIG, x1: 0, y0: -BIG, y1: wallTop }, { x0: -BIG, x1: BIG, y0: -BIG, y1: 0 }],
      box: { x0: 0, x1: reach + R * 1.2, y0: lo0 - 0.5, y1: Math.max(hi0, sy + R) + 0.5 },
      inside: (x, y) => { if (x < 0 || x > reach + R * 0.9) return false; const u = Math.min(1, x / reach); return y >= lerp(lo0, lo1, u) && y <= lerp(hi0, hi1 + (u > 0.75 ? R * 0.5 : 0), u); },
      anchors: line(0, lo0 + 0.1, 0, Math.min(hi0, wallTop - 0.25), sp * 1.0, { x: -1, y: 0 }),
      view: { x0: -0.9, x1: reach + R + 0.6, y0: 0, y1: Math.max(wallTop, sy + R) + 0.4 },
      viewBand: 0.06,
    };
  }
  if (kind === 'cradle') {
    const spread = j(S.spread), hang = j(S.hang, 0.1);
    const ceil = rng.range(8.6, 9.6), sy = ceil - hang, cx = rng.range(-0.5, 0.5);
    const seat = { x: cx, y: sy };
    const yb = sy - R - 1.1; // bottom of the basket
    const halfW = (y) => { const u = Math.max(0, Math.min(1, (y - yb) / (ceil - yb))); return R * 0.85 + (spread - R * 0.85) * Math.pow(u, 0.75) + (y > sy - R && y < sy + R ? R * 0.9 : 0); };
    const two = rng() < 0.5; // hung from two hooks instead of the whole beam
    const anchors = two
      ? [...line(cx - spread, ceil, cx - spread * 0.45, ceil, sp * 1.05, { x: 0, y: 1 }), ...line(cx + spread * 0.45, ceil, cx + spread, ceil, sp * 1.05, { x: 0, y: 1 })]
      : line(cx - spread, ceil, cx + spread, ceil, sp * 1.05, { x: 0, y: 1 });
    return {
      kind, R, seat,
      terrain: [{ x0: -BIG, x1: BIG, y0: ceil, y1: BIG }, { x0: -BIG, x1: BIG, y0: -BIG, y1: 0 }],
      box: { x0: cx - spread - 1, x1: cx + spread + 1, y0: yb - 0.3, y1: ceil },
      inside: (x, y) => y >= yb && y < ceil && Math.abs(x - cx) <= halfW(y),
      anchors,
      view: { x0: cx - spread - 0.6, x1: cx + spread + 0.6, y0: 0, y1: ceil + 0.7 },
      viewBand: 0.06,
    };
  }
  // mound and tower: grow from the ground up, stone on top
  const tower = kind === 'tower';
  const W = j(S.width), H = j(S.height, 0.06);
  const cx0 = rng.range(-0.5, 0.5) * (tower ? 0.6 : 1);
  const wob = Array.from({ length: 3 }, () => ({ f: rng.range(1.5, 3.5), ph: rng.range(0, 6.28), k: rng.range(0.05, tower ? 0.08 : 0.12) }));
  const halfW = tower
    ? (y) => { const u = y / H; let w = (W / 2) * (1 - 0.25 * u) + (R * 1.15 - (W / 2) * 0.75) * Math.max(0, (u - 0.85) / 0.15); for (const o of wob) w *= 1 + o.k * Math.sin(o.f * u * 6.28 + o.ph); return w; }
    : (y) => { const u = y / H; let w = (W / 2) * (1 - u) * (1 - u * 0.15) + (R * 1.25) * u; for (const o of wob) w *= 1 + o.k * Math.sin(o.f * u * 6.28 + o.ph); return w; };
  const holes = Array.from({ length: tower ? rng.int(1, 2) : rng.int(1, 3) }, () => ({ x: rng.range(-W * 0.2, W * 0.2), y: rng.range(H * 0.25, H * 0.6), r: rng.range(0.6, tower ? 0.9 : 1.2) }));
  const lean = tower ? rng.range(-0.06, 0.06) : 0;
  const inside = (x, y) => y >= 0 && y <= H && Math.abs(x - cx0 * (y / H) - lean * y) <= halfW(y) && !holes.some((h) => Math.hypot(x - h.x, y - h.y) < h.r);
  const anchors = [];
  for (let x = -W / 2; x <= W / 2; x += sp * 1.1) if (inside(x, 0.01)) anchors.push({ x: x + rng.range(-0.1, 0.1), y: 0, into: { x: 0, y: -1 } });
  const seatX = cx0 + lean * H;
  return {
    kind, R, seat: { x: seatX, y: H + R * 0.35 },
    terrain: [{ x0: -BIG, x1: BIG, y0: -BIG, y1: 0 }],
    box: { x0: -W / 2 - 1, x1: W / 2 + 1, y0: 0, y1: H },
    inside, anchors,
    view: { x0: Math.min(-W / 2, seatX - R) - 0.3, x1: Math.max(W / 2, seatX + R) + 0.3, y0: 0, y1: H + R * 1.4 },
    viewBand: 0.08,
  };
}

// Evenly spaced anchor points along a straight stretch of rock surface.
function line(x0, y0, x1, y1, step, into) {
  const L = Math.hypot(x1 - x0, y1 - y0); const n = Math.max(1, Math.round(L / step)); const out = [];
  for (let k = 0; k <= n; k++) out.push({ x: x0 + (x1 - x0) * (k / n), y: y0 + (y1 - y0) * (k / n), into });
  return out;
}

// Distance from a point to the nearest terrain box (0 inside one).
export function terrainDist(terrain, x, y) {
  let d = Infinity;
  for (const b of terrain) { const dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1); d = Math.min(d, Math.hypot(dx, dy)); }
  return d;
}
// Does segment a→b pass through the inside of a terrain box (shrunk by eps so surface anchors may touch it)?
export function segHitsTerrain(terrain, ax, ay, bx, by, eps = 0.03) {
  for (const B of terrain) {
    const x0 = B.x0 + eps, x1 = B.x1 - eps, y0 = B.y0 + eps, y1 = B.y1 - eps;
    let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay; let hit = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
      if (p === 0) { if (q < 0) { hit = false; break; } continue; }
      const r = q / p; if (p < 0) { if (r > t1) { hit = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { hit = false; break; } if (r < t1) t1 = r; }
    }
    if (hit && t0 <= t1) return true;
  }
  return false;
}
