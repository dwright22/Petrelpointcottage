/**
 * Petrel Point Cottages: words for a line that is read out (role="status").
 *
 * The line is emptied first and filled on the next frame, so the same words
 * twice in a row (the same press turned down again) are read out both times.
 * A screen reader says nothing when a line is given the words it already has.
 *
 * No browser in here: the page hands in the line and its frames, so the
 * order of things can be tested.
 */

/** The line itself. Words go in as text, never as markup. */
export interface Line {
  textContent: string | null;
}

/** The browser's requestAnimationFrame and cancelAnimationFrame. */
export interface Frames {
  request(callback: () => void): number;
  cancel(id: number): void;
}

export interface Speaker {
  /** Reads a line out. Empty words empty the line. */
  say(text: string): void;
  /** Lets go of words that are still waiting for their frame, when the page puts the line away. */
  stop(): void;
}

export function speaker(line: Line, frames: Frames): Speaker {
  let waiting: number | null = null;
  const stop = (): void => {
    if (waiting !== null) frames.cancel(waiting);
    waiting = null;
  };
  return {
    say(text) {
      stop();
      line.textContent = '';
      if (!text) return;
      waiting = frames.request(() => {
        waiting = null;
        line.textContent = text;
      });
    },
    stop,
  };
}
