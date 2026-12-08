import { describe, expect, it } from 'vitest';
import { stepPhoto } from './gallery';

describe('Petrel Point photo viewer', () => {
  it('steps through a gallery and wraps at both ends', () => {
    expect(stepPhoto(0, 1, 4)).toBe(1);
    expect(stepPhoto(3, 1, 4)).toBe(0);
    expect(stepPhoto(0, -1, 4)).toBe(3);
    expect(stepPhoto(2, -1, 4)).toBe(1);
  });

  it('stays put in a gallery of one, and when asked to step nowhere', () => {
    expect(stepPhoto(0, 1, 1)).toBe(0);
    expect(stepPhoto(0, -1, 1)).toBe(0);
    expect(stepPhoto(1, 0, 4)).toBe(1);
  });

  it('takes big steps without leaving the gallery', () => {
    expect(stepPhoto(1, 10_001, 4)).toBe(2);
    expect(stepPhoto(1, -10_001, 4)).toBe(0);
  });

  it('goes back to the first photo when handed something that is not a photo', () => {
    expect(stepPhoto(0, 1, 0)).toBe(0);
    expect(stepPhoto(0, 1, -2)).toBe(0);
    expect(stepPhoto(0, 1, 2.5)).toBe(0);
    expect(stepPhoto(9, 1, 4)).toBe(0);
    expect(stepPhoto(4, -1, 4)).toBe(0);
    expect(stepPhoto(-3, 1, 4)).toBe(0);
    expect(stepPhoto(Number.NaN, 1, 4)).toBe(0);
    expect(stepPhoto(1.5, 1, 4)).toBe(0);
    expect(stepPhoto(1, 0.5, 4)).toBe(0);
    expect(stepPhoto(1, Number.POSITIVE_INFINITY, 4)).toBe(0);
  });
});
