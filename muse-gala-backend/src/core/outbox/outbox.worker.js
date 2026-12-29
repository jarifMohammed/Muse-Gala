import cron from 'node-cron';
import { OutboxEvent } from './outbox.model.js';
import { sendEmail } from '../../lib/resendEmial.js';
import logger from '../config/logger.js';

const BASE_BACKOFF_MS = 30 * 1000;

export const computeOutboxBackoffMs = (attempts, baseMs = BASE_BACKOFF_MS) => {
  const shift = Math.max(0, attempts - 1);
  return baseMs * (2 ** shift);
};

export const enqueueOutboxEvent = async (
  { type, payload, idempotencyKey },
  { session = null, model = OutboxEvent } = {}
) => {
  const doc = {
    type,
    payload,
    idempotencyKey,
    status: 'Pending',
    nextAttemptAt: new Date()
  };

  if (session) {
    const [created] = await model.create([doc], { session });
    return created;
  }
  return model.create(doc);
};

const defaultDispatch = async (event) => {
  if (event.type === 'email.send') {
    const { to, subject, html } = event.payload || {};
    await sendEmail({ to, subject, html });
    return;
  }
  throw new Error(`Unsupported outbox event type: ${event.type}`);
};

export const drainOutboxBatch = async ({
  limit = 20,
  now = new Date(),
  model = OutboxEvent,
  dispatch = defaultDispatch,
  baseBackoffMs = BASE_BACKOFF_MS
} = {}) => {
  const summary = { claimed: 0, sent: 0, retried: 0, failed: 0 };

  for (let i = 0; i < limit; i++) {
    // Atomically claim the next due event so concurrent workers never double-send.
    const event = await model.findOneAndUpdate(
      { status: 'Pending', nextAttemptAt: { $lte: now } },
      { $set: { status: 'Processing' }, $inc: { attempts: 1 } },
      { new: true, sort: { nextAttemptAt: 1 } }
    );
    if (!event) break;

    summary.claimed += 1;

    try {
      await dispatch(event);
      await model.findByIdAndUpdate(event._id, {
        $set: { status: 'Sent', sentAt: now, lastError: null }
      });
      summary.sent += 1;
    } catch (err) {
      const maxAttempts = event.maxAttempts || 5;
      const exhausted = event.attempts >= maxAttempts;
      const update = exhausted
        ? { status: 'Failed', lastError: err.message }
        : {
            status: 'Pending',
            lastError: err.message,
            nextAttemptAt: new Date(
              now.getTime() + computeOutboxBackoffMs(event.attempts, baseBackoffMs)
            )
          };

      await model.findByIdAndUpdate(event._id, { $set: update });
      if (exhausted) {
        summary.failed += 1;
      } else {
        summary.retried += 1;
      }
    }
  }

  return summary;
};

export const initOutboxWorker = () => {
  cron.schedule('* * * * *', async () => {
    try {
      const res = await drainOutboxBatch();
      if (res.claimed > 0) {
        logger.info('[OutboxWorker] Drained batch', res);
      }
    } catch (err) {
      logger.error('[OutboxWorker] Batch error:', err);
    }
  });
  logger.info('[OutboxWorker] Initialized and scheduled (every minute).');
};
