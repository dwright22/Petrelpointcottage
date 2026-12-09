'use client';

import { type RefObject, useEffect, useRef } from 'react';
import type { Spoken } from '@/lib/box-state';
import { speaker } from '@/lib/speaker';

/**
 * Reads a line out. Give the ref it returns to the element with
 * role="status": the element is drawn empty, and each new turn of `spoken`
 * empties it and fills it on the next frame (see ../lib/speaker), so the same
 * words twice in a row are read out both times.
 *
 * The first turn it is handed is spoken too. A link that has gone stale
 * starts at turn 1, and what could not be kept has to be said as the page opens.
 *
 * The words are written in an effect, never while drawing, so what the server
 * sent and the first draw in the browser are the same empty line.
 */
export function useSpeaker<T extends HTMLElement>(spoken: Spoken | null): RefObject<T | null> {
  const line = useRef<T>(null);
  const turn = spoken?.turn;
  const text = spoken?.text;
  useEffect(() => {
    if (!line.current || turn === undefined || text === undefined) return;
    const voice = speaker(line.current, {
      request: (callback) => window.requestAnimationFrame(callback),
      cancel: (id) => window.cancelAnimationFrame(id),
    });
    voice.say(text);
    // Words still waiting for their frame are let go of when a later turn takes over, or the line is put away.
    return voice.stop;
  }, [turn, text]);
  return line;
}
