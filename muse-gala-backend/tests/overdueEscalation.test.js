import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getSydneyStartOfDay,
  getDaysOverdueSydney,
  resolveSafeReturnUrl
} from '../src/lib/overdueEscalationJob.js';

describe('overdueEscalationJob timezone helpers', () => {
  it('computes Sydney start-of-day in UTC across UTC date boundaries (AEST UTC+10)', () => {
    // 2026-06-15T15:00:00Z is already 2026-06-16 01:00 AEST in Sydney.
    const utcInstant = new Date('2026-06-15T15:00:00.000Z');
    const startOfSydneyDay = getSydneyStartOfDay(utcInstant);
    assert.equal(startOfSydneyDay.toISOString(), '2026-06-15T14:00:00.000Z');
  });

  it('computes days overdue relative to Sydney calendar days, not server clock', () => {
    const rentalEndDate = new Date('2026-06-14T10:00:00.000Z'); // 2026-06-14 20:00 AEST
    const nowInSydneyNextDay = new Date('2026-06-15T14:30:00.000Z'); // 2026-06-16 00:30 AEST
    assert.equal(getDaysOverdueSydney(rentalEndDate, nowInSydneyNextDay), 2);
  });

  it('never generates /return/undefined when returnToken is missing', () => {
    const fallback = resolveSafeReturnUrl(undefined, (tok) => `https://app.test/return/${tok}`);
    assert.equal(fallback.includes('undefined'), false);

    const valid = resolveSafeReturnUrl('tok_abc', (tok) => `https://app.test/return/${tok}`);
    assert.equal(valid, 'https://app.test/return/tok_abc');
  });
});
