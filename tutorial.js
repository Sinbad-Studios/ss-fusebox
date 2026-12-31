// The guided tutorial: what each card says, which board it stands on, what
// it spotlights and what the player has to do. ui.js draws it. The board clock,
// heat, stress and overload never run here: the only things that move are the
// bank being vented and the 1.5 second hold on the last lesson.
import { TRAINING, act, createState } from './circuit.js';

export const LESSONS = 6;

// at: what to spotlight. do: the one move that is allowed, or nothing for a
// reading card. done: the text once that move is made. set: tweaks the state.
export const FRAMES = [
  { lesson: 1, title: 'Reading the board', board: 'read', at: { bus: true },
    text: 'Power enters at the <b>+12 V bus</b> on the left and flows along each numbered cable. Moving pulses mean current is flowing.' },
  { lesson: 1, title: 'Reading the board', board: 'read', at: { districts: true },
    text: 'Each cable feeds a <b>district</b>. The big number is the power it gets now. The <b>→ number</b> is the target you need to match.' },
  { lesson: 1, title: 'Cable heat', board: 'read', at: { rows: [0, 1, 2] }, set: s => { s.heat = [.05, .5, .95]; },
    text: '<span class="scale"><i></i>Cool <i></i>Warm <i></i>Critical</span>Cables heat up under load: teal is safe, amber is hot, <b>red is about to burn out</b>.' },
  { lesson: 2, title: 'Snip a cable', board: 'snip', at: { spot: [0, 'snip'] }, do: { kind: 'snip', row: 0 }, coach: 1, verb: 'Tap the scissors',
    text: 'District A is getting too much power. <b>Tap the scissors</b> on cable 1. It uses one snip.',
    done: 'Less power reaches A, and it is now on target. Snips are limited and can’t be undone.' },
  { lesson: 2, title: 'Red cables and fatal cuts', board: 'red', at: { rows: [0] },
    text: '<b>Red cables are decoys.</b> Snipping one halves your time. Any cut that leaves no way to win is fatal and ends the round at once.' },
  { lesson: 3, title: 'Connect a jumper', board: 'jump', at: { rows: [1], pins: true }, do: { kind: 'jump', from: 1, to: 1 }, coach: 3, verb: 'Drag + to −',
    text: '<b>Drag from the + pin to the − pin</b> to bridge the gap with a jumper lead.',
    done: 'District B has power. You can have <b>two leads</b> in place at once. Tap a connected pin to take one back.' },
  { lesson: 4, title: 'Flip a switch', board: 'flip', at: { spot: [1, 'flip'] }, do: { kind: 'flip', row: 1 }, coach: 2, verb: 'Tap the switch',
    text: 'Orange switches choose between two routes. <b>Tap the switch</b> to send cable 2 to district B.',
    done: 'Both districts share one supply, so closing one route pushes more current through the others. Watch every reading after each move.' },
  { lesson: 4, title: 'Diodes and banks', board: 'parts', at: { rows: [0, 1] },
    text: 'A <b>diode</b> (arrow, cable 1) passes current one way only. A <b>capacitor bank</b> (fan, cable 2) stores charge: cutting a full one adds 55% grid stress.' },
  { lesson: 5, title: 'Vent the heat', board: 'vent', at: { spot: [0, 'vent'] }, do: { kind: 'vent', row: 0 }, coach: 4, verb: 'Press and hold',
    set: s => { s.heat[0] = .85; },
    text: '<b>Press and hold the fan</b> until its ring is empty. Venting drains the bank and cools the cable before it burns out.',
    done: 'The bank is empty and the cable is cool, so it is now safe to snip.' },
  { lesson: 6, title: 'Winning a board', board: 'snip', at: { el: 'meters' }, hold: true, set: s => { act(s, { kind: 'snip', row: 0 }); s.events.length = 0; },
    text: 'Put <b>every district on target</b> and keep it there for <b>1.5 seconds</b>. Watch the Balanced meter fill…',
    done: '<b>Grid online!</b> Every district held its target for 1.5 seconds, so this board is won.' },
  { lesson: 6, title: 'Losing and retrying', board: 'snip', at: {}, last: true,
    text: 'A round ends at once if a cut leaves <b>no way to win</b>, if grid stress or a district overload fills up, or if time runs out. <b>Retry</b> is always free and resets the board.' },
];

export function openFrame(i) {
  const f = FRAMES[i], s = createState(TRAINING[f.board]);
  f.set?.(s);
  return s;
}
// Only the spotlighted move counts; everything else is locked.
export const allowed = (f, m) => Boolean(f?.do) && Object.entries(f.do).every(([k, v]) => m[k] === v);
// Whether a control on the board belongs to the move being taught.
export const isTarget = (f, spot) => Boolean(f?.do) && spot.row === (f.do.row ?? f.do.from) &&
  spot.kind === (f.do.kind === 'jump' ? 'pin' : f.do.kind);
// Holding the fan drains the bank and cools its cable at the speed of play.
export function ventFrame(s, row, dt) {
  s.charge[row] = Math.max(0, s.charge[row] - 1.6 * dt);
  s.heat[row] = Math.max(0, s.heat[row] - .8 * dt);
  return s.charge[row] === 0;
}
// Card position: the bottom of the screen when it fits below the spotlight,
// else whichever end has more room; the middle without a spotlight.
export function placeCard(hole, height, room) {
  const bottom = Math.max(8, room - height - 8);
  if (!hole) return Math.max(8, (room - height) / 2);
  const below = room - hole.y - hole.h;
  return below >= height + 10 || below >= hole.y ? bottom : 8;
}
