// Sound hooks. Silent on purpose: Arjun will choose the sound design (synthesized with Web Audio).
// Events: 'cut' (player breaks a branch), 'snap' (overload break), 'creak' (a branch starts to give),
// 'debris' (pieces fall free), 'bank' (score locked in), 'fail' (the stone falls).
export const sound = { enabled: false };
export function sfx(name, ev) { if (!sound.enabled) return; /* to be designed */ }
