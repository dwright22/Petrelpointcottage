/**
 * Petrel Point Cottages: moving the focus where the booking box asks (a day
 * of the calendar, a field, the sample confirmation).
 *
 * The page finds the element and hands it in. When it is not there the focus
 * stays where it was, which a keyboard or screen reader user would notice and
 * nobody else would, so the console is told.
 *
 * No browser in here: the element and the console are handed in, so both
 * ways it can go are tested.
 */
import type { Focus } from './box-state';

/** The two things the page asks of the element that takes the focus. */
export interface FocusTarget {
  focus(options?: { preventScroll?: boolean }): void;
  scrollIntoView(options?: { block?: 'center' }): void;
}

/** What goes in the console when the element to focus is not in the box. Nothing a visitor typed is in it. */
export function focusWarning(focus: Focus): string {
  switch (focus.to) {
    case 'day':
    case 'stop':
      return '[petrel] The focus could not be put back in the calendar, because the day it should go to was not found.';
    case 'name':
      return '[petrel] The focus could not be moved, because the name field was not found.';
    case 'email':
      return '[petrel] The focus could not be moved, because the email field was not found.';
    case 'done':
      return '[petrel] The focus could not be moved, because the sample confirmation was not found.';
  }
}

/**
 * Gives the element the focus. From the phone bar (scroll) it is brought to
 * the middle of the window first, then takes the focus without a second jump.
 * With no element there is nothing to focus: the console is warned, and the
 * answer is false.
 */
export function moveFocus(target: FocusTarget | null, focus: Focus, warn: (message: string) => void): boolean {
  if (target === null) {
    warn(focusWarning(focus));
    return false;
  }
  if ('scroll' in focus && focus.scroll) {
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  } else {
    target.focus();
  }
  return true;
}
