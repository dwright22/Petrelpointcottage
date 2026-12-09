import { describe, expect, it } from 'vitest';
import type { Focus } from './box-state';
import { type FocusTarget, focusWarning, moveFocus } from './focus';

/** An element that remembers what was asked of it, in order. */
function fakeTarget() {
  const calls: string[] = [];
  const target: FocusTarget = {
    focus: (options) => calls.push(options?.preventScroll ? 'focus without scrolling' : 'focus'),
    scrollIntoView: (options) => calls.push(`scroll to ${options?.block ?? 'the top'}`),
  };
  return { target, calls };
}

/** Somewhere to put warnings, in place of the console. */
function fakeConsole() {
  const warned: string[] = [];
  return { warned, warn: (message: string) => warned.push(message) };
}

describe('moving the focus where the booking box asks', () => {
  it('gives the element the focus, and warns about nothing', () => {
    const { target, calls } = fakeTarget();
    const { warned, warn } = fakeConsole();
    expect(moveFocus(target, { to: 'stop' }, warn)).toBe(true);
    expect(calls).toEqual(['focus']);
    expect(warned).toEqual([]);
  });

  it('from the phone bar, brings the element to the middle of the window first and then takes the focus without a second jump', () => {
    const { target, calls } = fakeTarget();
    const { warned, warn } = fakeConsole();
    expect(moveFocus(target, { to: 'name', scroll: true }, warn)).toBe(true);
    expect(calls).toEqual(['scroll to center', 'focus without scrolling']);
    expect(moveFocus(target, { to: 'done', scroll: false }, warn)).toBe(true);
    expect(calls).toEqual(['scroll to center', 'focus without scrolling', 'focus']);
    expect(warned).toEqual([]);
  });

  it('warns in the console, once, when the day to go back to in the calendar is not there', () => {
    for (const focus of [{ to: 'stop' }, { to: 'day', iso: '2027-01-12' }] satisfies Focus[]) {
      const { warned, warn } = fakeConsole();
      expect(moveFocus(null, focus, warn)).toBe(false);
      expect(warned).toEqual(['[petrel] The focus could not be put back in the calendar, because the day it should go to was not found.']);
    }
  });

  it('warns for the other places the focus can be sent, naming the one that is missing', () => {
    expect(focusWarning({ to: 'name', scroll: false })).toBe('[petrel] The focus could not be moved, because the name field was not found.');
    expect(focusWarning({ to: 'email' })).toBe('[petrel] The focus could not be moved, because the email field was not found.');
    expect(focusWarning({ to: 'done', scroll: false })).toBe('[petrel] The focus could not be moved, because the sample confirmation was not found.');
    const { warned, warn } = fakeConsole();
    expect(moveFocus(null, { to: 'email' }, warn)).toBe(false);
    expect(warned).toEqual([focusWarning({ to: 'email' })]);
  });

  it('puts nothing a visitor typed, and no date, in the warning', () => {
    expect(focusWarning({ to: 'day', iso: '<script>' })).not.toMatch(/[<>]|script/);
    expect(focusWarning({ to: 'day', iso: '2027-01-12' })).not.toContain('2027');
  });
});
