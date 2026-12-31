// @vitest-environment node
import { describe, expect, it } from 'vitest';
// @ts-expect-error The static ES module runs directly in the game.
import { FRAMES, LESSONS, allowed, isTarget, openFrame, placeCard, ventFrame } from '../tutorial.js';
// @ts-expect-error The static ES module runs directly in the game.
import { act, balanced } from '../circuit.js';
// @ts-expect-error The static ES module runs directly in the game.
import { DUCKED, cue } from '../music.js';

type Frame = { lesson: number; text: string; done?: string; do?: { kind: string; row?: number; from?: number }; hold?: boolean; last?: boolean };
const frames = FRAMES as Frame[];

describe('FuseBox tutorial', () => {
  it('covers six lessons in order, with four hands-on moves and the winning hold', () => {
    expect([...new Set(frames.map(f => f.lesson))]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(LESSONS).toBe(6);
    expect(frames.flatMap(f => f.do ? [f.do.kind] : [])).toEqual(['snip', 'jump', 'flip', 'vent']);
    for (const f of frames) if (f.do || f.hold) expect(f.done).toBeTruthy();
    expect(frames.filter(f => f.last)).toEqual([frames.at(-1)]);
  });

  it('puts every district on target after each snip, jumper and switch lesson', () => {
    frames.forEach((f, i) => {
      if (!f.do || f.do.kind === 'vent') return;
      const s = openFrame(i);
      expect(balanced(s)).toBe(false);
      expect(allowed(f, f.do)).toBe(true);
      expect(act(s, f.do)).toBe(true);
      expect(balanced(s)).toBe(true);
    });
  });

  it('starts each card from a fresh board, so Back never carries a move over', () => {
    const i = frames.findIndex(f => f.do?.kind === 'snip'), s = openFrame(i);
    act(s, frames[i].do);
    expect(openFrame(i).cut).toEqual([false, false]);
  });

  it('locks every move and control except the one being taught', () => {
    const jump = frames.find(f => f.do?.kind === 'jump')!, flip = frames.find(f => f.do?.kind === 'flip')!;
    expect(allowed(jump, { kind: 'unplug', from: 1 })).toBe(false);
    expect(allowed(flip, { kind: 'flip', row: 0 })).toBe(false);
    expect(allowed(frames[0], { kind: 'snip', row: 0 })).toBe(false);
    expect(isTarget(jump, { kind: 'pin', row: 1 })).toBe(true);
    expect(isTarget(flip, { kind: 'pin', row: 1 })).toBe(false);
    expect(isTarget(frames[0], { kind: 'snip', row: 0 })).toBe(false);
  });

  it('drains the bank only while the fan is held, without touching clock, stress or overload', () => {
    const s = openFrame(frames.findIndex(f => f.do?.kind === 'vent')), { remaining, tick } = s;
    let t = 0;
    while (!ventFrame(s, 0, .05)) t += .05;
    expect(t).toBeGreaterThan(.4);
    expect(t).toBeLessThan(.8);
    expect(s.heat[0]).toBeLessThan(.4);
    expect([s.remaining, s.tick, s.stress, s.overload]).toEqual([remaining, tick, 0, [0]]);
  });

  it('opens the winning lesson on a balanced board', () => {
    const s = openFrame(frames.findIndex(f => f.hold));
    expect([balanced(s), s.hold, s.events]).toEqual([true, 0, []]);
  });

  it('ducks the in-game track during the tutorial', () => {
    expect(cue('tutorial')).toEqual(['game', DUCKED]);
  });

  it('keeps the card clear of the spotlight and on screen', () => {
    expect(placeCard(null, 200, 640)).toBe(220);
    expect(placeCard({ x: 0, y: 100, w: 50, h: 100 }, 160, 640)).toBe(472);
    expect(placeCard({ x: 0, y: 430, w: 50, h: 100 }, 160, 640)).toBe(8);
  });
});
