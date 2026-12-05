// Builds a board off the main thread (Hard can take tens of seconds).
import { generateBoard, generateComplete } from './generator.js';
self.onmessage = (e) => {
  const { id, seed, params } = e.data; const t0 = performance.now();
  try { const b = params?.complete ? generateComplete(seed, params) : generateBoard(seed, params); self.postMessage({ id, board: b, ms: performance.now() - t0 }); }
  catch (err) { self.postMessage({ id, error: String(err), ms: performance.now() - t0 }); }
};
