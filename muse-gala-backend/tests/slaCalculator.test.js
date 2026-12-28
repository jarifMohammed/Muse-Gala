import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateSlaTimestamps } from '../src/lib/slaCalculator.js';

describe('calculateSlaTimestamps', () => {
  it('assigns 3-hour direct SLA and bypasses quiet hours when event is under 3 days away', (t) => {
    // 23:00 Sydney time (inside quiet hours 21:00–08:00) on 2026-06-15 UTC+10 -> 13:00Z
    const now = new Date('2026-06-15T13:00:00.000Z');
    t.mock.timers.enable({ apis: ['Date'], now });

    const eventDate = new Date('2026-06-17T00:00:00.000Z'); // ~1.46 days away
    const { slaExpiresAt, slaReminderAt } = calculateSlaTimestamps(eventDate);

    const expectedDurationMs = 3 * 3600 * 1000;
    assert.equal(slaExpiresAt.getTime() - now.getTime(), expectedDurationMs);
    assert.equal(slaReminderAt.getTime() - now.getTime(), expectedDurationMs / 2);
  });

  it('skips Sydney quiet hours (21:00–08:00 AEST) when event is 7+ days away', (t) => {
    // 2026-06-15T10:30:00Z is 20:30 AEST (UTC+10).
    // 30 minutes remain before 21:00 quiet hours, leaving 11.5h to resume at 08:00 AEST next day (19:30 AEST).
    const now = new Date('2026-06-15T10:30:00.000Z');
    t.mock.timers.enable({ apis: ['Date'], now });

    const eventDate = new Date('2026-06-25T10:30:00.000Z'); // 10 days away -> 12h SLA
    const { slaExpiresAt, slaReminderAt } = calculateSlaTimestamps(eventDate);

    assert.equal(slaExpiresAt.toISOString(), '2026-06-16T09:30:00.000Z');
    const totalMs = slaExpiresAt.getTime() - now.getTime();
    assert.equal(slaReminderAt.getTime() - now.getTime(), totalMs / 2);
  });

  it('uses 6-hour SLA when event is between 3 and 7 days away during daytime hours', (t) => {
    // 2026-01-10T00:00:00Z is 11:00 AEDT (UTC+11) — fully inside active daytime window.
    const now = new Date('2026-01-10T00:00:00.000Z');
    t.mock.timers.enable({ apis: ['Date'], now });

    const eventDate = new Date('2026-01-14T00:00:00.000Z'); // 4 days away -> 6h SLA
    const { slaExpiresAt, slaReminderAt } = calculateSlaTimestamps(eventDate);

    assert.equal(slaExpiresAt.getTime() - now.getTime(), 6 * 3600 * 1000);
    assert.equal(slaReminderAt.getTime() - now.getTime(), 3 * 3600 * 1000);
  });
});
