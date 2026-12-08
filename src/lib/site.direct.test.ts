import { describe, expect, it, vi } from 'vitest';

// The saving is changed here, and only here, to show that the words on the
// page follow the number in ./booking and are not typed in a second time.
vi.mock('./booking', async (original) => ({ ...(await original<typeof import('./booking')>()), DIRECT_PERCENT: 15 }));

describe('Petrel Point Cottages: the book direct saving in words', () => {
  it('reads the saving from the planner, so the answer and the price can never disagree', async () => {
    const { FAQ } = await import('./site');
    const answer = FAQ.find((item) => item.question === 'What does booking direct save me?')?.answer;
    expect(answer).toBe('Booking on this site takes 15% off the nightly rate. The saving is its own line in the price, so you can see it.');
    for (const item of FAQ) expect(item.answer.includes('10%'), item.question).toBe(false);
  });
});
