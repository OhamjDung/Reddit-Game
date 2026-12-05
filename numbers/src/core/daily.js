// Which puzzle is "today". Rolls over at midnight UTC.
import { hashStr } from './rng.js';
const EPOCH = Date.UTC(2026, 0, 1);
export const TIERS = ['easy', 'medium', 'hard'];
export function dayIndexFor(date) { return Math.round((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - EPOCH) / 86400000); }
export function dateForDay(i) { return new Date(EPOCH + i * 86400000); }
export function isoDay(i) { return dateForDay(i).toISOString().slice(0, 10); }
export function seedFor(dayIndex, tier) { return hashStr(`primeline|${isoDay(dayIndex)}|${tier}`); }
// Primeline Complete has one board a day, kept apart from the three tiers (it is not on the Reddit app yet).
export const COMPLETE_TIER = 'complete';
export function dailyInfo(date = new Date()) { const dayIndex = dayIndexFor(date); return { dayIndex, iso: isoDay(dayIndex), paletteIndex: dayIndex, tiers: TIERS.map((tier) => ({ tier, seed: seedFor(dayIndex, tier) })), complete: { tier: COMPLETE_TIER, seed: seedFor(dayIndex, COMPLETE_TIER) } }; }
