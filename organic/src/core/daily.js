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

// The scene rotates day by day: mound, bridge, tower, ledge, hanging cradle.
export function sceneForDay(dayIndex) {
  return SCENES[((dayIndex % SCENES.length) + SCENES.length) % SCENES.length];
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
    scene: sceneForDay(dayIndex),
    paletteIndex: dayIndex,
    tiers: TIERS.map((tier) => ({ tier, seed: seedFor(dayIndex, tier) })),
  };
}
