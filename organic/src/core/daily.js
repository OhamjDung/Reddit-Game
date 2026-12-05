// Which puzzle is "today". Rolls over at midnight UTC.
import { hashStr } from './rng.js';
import { SCENES } from './scenes.js';

const EPOCH = Date.UTC(2026, 0, 1);
export const TIERS = ['easy', 'medium', 'hard'];

export function dayIndexFor(date) {
  const d = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((d - EPOCH) / 86400000);
}

export function dateForDay(dayIndex) {
  return new Date(EPOCH + dayIndex * 86400000);
}

export function isoDay(dayIndex) {
  return dateForDay(dayIndex).toISOString().slice(0, 10);
}

// Every day is a slime mold now. The fusing tree is still in the dev panel.
export function generatorForDay() {
  return 'mold';
}

// Each level gets its own scene, and each level's scene moves on one step a day through
// mound, bridge, tower, ledge, hanging cradle. Medium is two steps ahead of Easy and Hard four, so the
// three levels never share a scene on the same day.
const SCENE_STEP = { easy: 0, medium: 2, hard: 4 };
export function sceneFor(dayIndex, tier) {
  const i = dayIndex + (SCENE_STEP[tier] ?? 0);
  return SCENES[((i % SCENES.length) + SCENES.length) % SCENES.length];
}

export function seedFor(dayIndex, tier, sub = 0) {
  return hashStr(`${isoDay(dayIndex)}|${tier}|${sub}`);
}

export function dailyInfo(date = new Date()) {
  const dayIndex = dayIndexFor(date);
  return {
    dayIndex,
    iso: isoDay(dayIndex),
    generator: generatorForDay(dayIndex),
    paletteIndex: dayIndex,
    tiers: TIERS.map((tier) => ({ tier, seed: seedFor(dayIndex, tier), scene: sceneFor(dayIndex, tier) })),
  };
}
