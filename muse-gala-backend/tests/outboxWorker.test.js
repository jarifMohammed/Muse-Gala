import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOutboxBackoffMs,
  drainOutboxBatch,
  enqueueOutboxEvent
} from '../src/core/outbox/outbox.worker.js';

describe('Transactional Outbox worker', () => {
  it('writes outbox event inside caller Mongo session when provided', async () => {
    const fakeSession = { id: 'sess-1' };
    let capturedArgs;
    const fakeModel = {
      create: async (...args) => {
        capturedArgs = args;
        return [{ _id: 'evt-1', ...args[0][0] }];
      }
    };

    const created = await enqueueOutboxEvent(
      { type: 'email.send', payload: { to: 'a@b.com' }, idempotencyKey: 'realloc:b1:1' },
      { session: fakeSession, model: fakeModel }
    );

    assert.equal(created._id, 'evt-1');
    assert.deepEqual(capturedArgs[1], { session: fakeSession });
    assert.equal(capturedArgs[0][0].status, 'Pending');
  });

  it('marks claimed event as Sent when dispatch succeeds', async () => {
    const queue = [{ _id: 'e1', type: 'email.send', payload: { to: 'lender@test.com' }, attempts: 1, maxAttempts: 5 }];
    const updates = [];
    const fakeModel = {
      findOneAndUpdate: async () => queue.shift() || null,
      findByIdAndUpdate: async (id, update) => {
        updates.push({ id, update });
      }
    };

    let dispatched = 0;
    const summary = await drainOutboxBatch({
      model: fakeModel,
      now: new Date('2026-12-29T00:00:00.000Z'),
      dispatch: async () => {
        dispatched += 1;
      }
    });

    assert.deepEqual(summary, { claimed: 1, sent: 1, retried: 0, failed: 0 });
    assert.equal(dispatched, 1);
    assert.equal(updates[0].update.$set.status, 'Sent');
  });

  it('schedules exponential backoff retry on transient error', async () => {
    const now = new Date('2026-12-29T00:00:00.000Z');
    const queue = [{ _id: 'e2', type: 'email.send', payload: {}, attempts: 2, maxAttempts: 5 }];
    const updates = [];
    const fakeModel = {
      findOneAndUpdate: async () => queue.shift() || null,
      findByIdAndUpdate: async (_id, update) => {
        updates.push(update.$set);
      }
    };

    const summary = await drainOutboxBatch({
      model: fakeModel,
      now,
      baseBackoffMs: 30_000,
      dispatch: async () => {
        throw new Error('resend 503');
      }
    });

    assert.deepEqual(summary, { claimed: 1, sent: 0, retried: 1, failed: 0 });
    assert.equal(updates[0].status, 'Pending');
    assert.equal(updates[0].lastError, 'resend 503');
    assert.equal(computeOutboxBackoffMs(2, 30_000), 60_000);
    assert.equal(updates[0].nextAttemptAt.getTime(), now.getTime() + 60_000);
  });

  it('marks event Failed once maxAttempts is reached', async () => {
    const queue = [{ _id: 'e3', type: 'email.send', payload: {}, attempts: 5, maxAttempts: 5 }];
    const updates = [];
    const fakeModel = {
      findOneAndUpdate: async () => queue.shift() || null,
      findByIdAndUpdate: async (_id, update) => {
        updates.push(update.$set);
      }
    };

    const summary = await drainOutboxBatch({
      model: fakeModel,
      dispatch: async () => {
        throw new Error('permanent bounce');
      }
    });

    assert.deepEqual(summary, { claimed: 1, sent: 0, retried: 0, failed: 1 });
    assert.equal(updates[0].status, 'Failed');
    assert.equal(updates[0].lastError, 'permanent bounce');
  });
});
