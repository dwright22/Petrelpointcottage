import { describe, expect, it } from 'vitest';
import { type Frames, speaker } from './speaker';

/** Frames that run only when the test says so, as a browser runs them before its next paint. */
function fakeFrames() {
  const waiting = new Map<number, () => void>();
  const cancelled: number[] = [];
  let last = 0;
  const frames: Frames = {
    request(callback) {
      last += 1;
      waiting.set(last, callback);
      return last;
    },
    cancel(id) {
      cancelled.push(id);
      waiting.delete(id);
    },
  };
  const paint = (): void => {
    const due = [...waiting.values()];
    waiting.clear();
    for (const callback of due) callback();
  };
  return { frames, paint, waiting, cancelled };
}

describe('a line that is read out', () => {
  it('is emptied first and filled on the next frame, so a screen reader hears a change', () => {
    const line = { textContent: 'Earlier words.' };
    const { frames, paint } = fakeFrames();
    speaker(line, frames).say('Check-in Tuesday 12 January 2027.');
    expect(line.textContent).toBe('');
    paint();
    expect(line.textContent).toBe('Check-in Tuesday 12 January 2027.');
  });

  it('says the same words twice in a row: the line is emptied between them', () => {
    const line = { textContent: '' };
    const { frames, paint } = fakeFrames();
    const voice = speaker(line, frames);
    voice.say('That night is booked.');
    paint();
    expect(line.textContent).toBe('That night is booked.');
    voice.say('That night is booked.');
    expect(line.textContent).toBe('');
    paint();
    expect(line.textContent).toBe('That night is booked.');
  });

  it('empties the line for empty words, and waits for no frame', () => {
    const line = { textContent: 'Check your name and email.' };
    const { frames, waiting } = fakeFrames();
    speaker(line, frames).say('');
    expect(line.textContent).toBe('');
    expect(waiting.size).toBe(0);
  });

  it('only says the last of two lines asked for before the next frame', () => {
    const line = { textContent: '' };
    const { frames, paint, waiting } = fakeFrames();
    const voice = speaker(line, frames);
    voice.say('3 guests.');
    voice.say('4 guests.');
    expect(waiting.size).toBe(1);
    paint();
    expect(line.textContent).toBe('4 guests.');
  });

  it('lets go of words that are waiting when empty words come after them', () => {
    const line = { textContent: '' };
    const { frames, paint, waiting } = fakeFrames();
    const voice = speaker(line, frames);
    voice.say('Showing January 2027.');
    voice.say('');
    expect(waiting.size).toBe(0);
    paint();
    expect(line.textContent).toBe('');
  });

  it('stops: words still waiting are never written, and what is on the line stays', () => {
    const line = { textContent: '' };
    const { frames, paint, waiting } = fakeFrames();
    const voice = speaker(line, frames);
    voice.say('Dates cleared.');
    paint();
    voice.say('2 guests.');
    voice.stop();
    expect(waiting.size).toBe(0);
    paint();
    expect(line.textContent).toBe('');
    // Stopping twice, or with nothing waiting, is harmless.
    expect(() => voice.stop()).not.toThrow();
  });

  it('writes words as text, never as markup', () => {
    const line = { textContent: '', innerHTML: 'untouched' };
    const { frames, paint } = fakeFrames();
    speaker(line, frames).say('<img src=x onerror=alert(1)>');
    paint();
    expect(line.textContent).toBe('<img src=x onerror=alert(1)>');
    expect(line.innerHTML).toBe('untouched');
  });
});
