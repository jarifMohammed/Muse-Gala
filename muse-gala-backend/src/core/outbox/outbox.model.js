import mongoose from 'mongoose';

const OutboxEventSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      index: true
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true
    },
    status: {
      type: String,
      enum: ['Pending', 'Processing', 'Sent', 'Failed'],
      default: 'Pending',
      index: true
    },
    attempts: {
      type: Number,
      default: 0
    },
    maxAttempts: {
      type: Number,
      default: 5
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    lastError: {
      type: String,
      default: null
    },
    sentAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

OutboxEventSchema.index({ status: 1, nextAttemptAt: 1 });

export const OutboxEvent = mongoose.model('OutboxEvent', OutboxEventSchema);
export default OutboxEvent;
