// Rewrites keyboard hints for touch players. Only known key phrasings are
// replaced, so callsigns (CV-14), angles (+10°) and plain text pass through.
const HINTS = [
  [/\bhit SPACE\b/g, 'tap CATAPULT'],
  [/\(Shift or Tab AB\)/g, '(right throttle or AB)'],
  [/\(S\)/g, '(pull stick down)'],
  [/\bHold S\b/g, 'Pull the stick down'],
  [/\bhold S\b/g, 'pull the stick down'],
  [/\bPress G\b/g, 'Tap GEAR'],
  [/\bPRESS R\b/g, 'TAP MSL'],
  [/\(G\)/g, '(GEAR)'],
  [/\(F\)/g, '(FLAP)'],
  [/\(B\)/g, '(BRK)'],
  [/\(X\)/g, '(tap FLARE)'],
  [/\(Tab\)/g, '(tap AB)'],
  [/\bwith H\b/g, 'with CUT R ENGINE'],
  [/\bUse Q or E for yaw\b/g, 'Use YAW L or YAW R'],
];

export function touchText(str) {
  return HINTS.reduce((text, [key, touch]) => text.replace(key, touch), String(str ?? ''));
}
