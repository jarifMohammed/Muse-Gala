import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_mock_key';

const { default: Payment } = await import('../src/entities/Payment/Booking/payment.model.js');
const { chargeUserOffSession } = await import('../src/entities/Payment/Booking/offSessionCharge.js');

describe('chargeUserOffSession', () => {
  const originalCreate = Payment.create;

  afterEach(() => {
    Payment.create = originalCreate;
  });

  it('rejects users without a saved customer ID or non-positive amounts', async () => {
    await assert.rejects(
      () => chargeUserOffSession({ user: {}, amount: 25, reason: 'damage', disputeId: 'd1' }, {}),
      /no saved payment method/
    );
    await assert.rejects(
      () => chargeUserOffSession({ user: { _id: 'u1', stripeCustomerId: 'cus_1' }, amount: 0, reason: 'damage', disputeId: 'd1' }, {}),
      /must be positive/
    );
  });

  it('persists Pending Payment first and sends payment._id as Stripe idempotencyKey with rounded cents', async () => {
    const events = [];
    const paymentDoc = {
      _id: 'pay_dispute_42',
      status: 'Pending',
      stripe: {},
      save: async () => {
        events.push(`save:${paymentDoc.status}`);
      }
    };

    Payment.create = async (doc) => {
      events.push(`create:${doc.status}`);
      return paymentDoc;
    };

    let capturedPayload;
    let capturedOptions;
    const mockStripe = {
      paymentMethods: { list: async () => ({ data: [{ id: 'pm_card_1' }] }) },
      paymentIntents: {
        create: async (payload, options) => {
          events.push('stripe.create');
          capturedPayload = payload;
          capturedOptions = options;
          return { id: 'pi_test_1', status: 'succeeded' };
        }
      }
    };

    const pi = await chargeUserOffSession(
      { user: { _id: 'u1', stripeCustomerId: 'cus_1' }, amount: 19.99, reason: 'late fee', disputeId: 'd1' },
      mockStripe
    );

    assert.equal(pi.id, 'pi_test_1');
    assert.deepEqual(events, ['create:Pending', 'stripe.create', 'save:Paid']);
    assert.deepEqual(capturedOptions, { idempotencyKey: 'pay_dispute_42' });
    assert.equal(capturedPayload.amount, 1999);
    assert.equal(capturedPayload.off_session, true);
    assert.equal(paymentDoc.status, 'Paid');
    assert.equal(paymentDoc.stripe.idempotencyKey, 'pay_dispute_42');
  });

  it('marks Payment as Failed and rethrows when Stripe rejects the charge', async () => {
    const paymentDoc = {
      _id: 'pay_dispute_99',
      status: 'Pending',
      stripe: {},
      save: async () => {}
    };
    Payment.create = async () => paymentDoc;

    const mockStripe = {
      paymentMethods: { list: async () => ({ data: [{ id: 'pm_card_1' }] }) },
      paymentIntents: {
        create: async () => {
          throw new Error('card_declined');
        }
      }
    };

    await assert.rejects(
      () => chargeUserOffSession(
        { user: { _id: 'u1', stripeCustomerId: 'cus_1' }, amount: 50, reason: 'late fee', disputeId: 'd2' },
        mockStripe
      ),
      /card_declined/
    );
    assert.equal(paymentDoc.status, 'Failed');
    assert.equal(paymentDoc.stripe.idempotencyKey, 'pay_dispute_99');
  });
});
