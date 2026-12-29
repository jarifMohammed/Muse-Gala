import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';

process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_mock_key';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_main_secret';
process.env.STRIPE_WEBHOOK_SECRET_CONNECTED = 'whsec_test_connected_secret';
process.env.RESEND_API_KEY = process.env.RESEND_API_KEY || 're_test_mock_key';

const { stripeWebhookHandler } = await import('../src/entities/webhook.js');
const { connectedAccountWebhookHandler } = await import('../src/entities/webhookAccounts.js');
const { handleBookingPaymentEvents } = await import('../src/entities/Payment/Booking/webhook.controller.js');
const { default: Payment } = await import('../src/entities/Payment/Booking/payment.model.js');
const { Booking } = await import('../src/entities/booking/booking.model.js');

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const createMockRes = () => ({
  statusCode: 200,
  body: undefined,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
  send(payload) {
    this.body = payload;
    return this;
  }
});

describe('Stripe webhook signature verification', () => {
  it('rejects main webhook requests with invalid signatures (400)', async () => {
    const req = {
      headers: { 'stripe-signature': 't=1,v1=bad_signature' },
      body: Buffer.from(JSON.stringify({ type: 'ping' }))
    };
    const res = createMockRes();

    await stripeWebhookHandler(req, res);

    assert.equal(res.statusCode, 400);
    assert.match(String(res.body), /Webhook Error:/);
  });

  it('accepts validly signed unhandled events and acknowledges with 200', async () => {
    const payload = JSON.stringify({
      id: 'evt_test_1',
      type: 'customer.created',
      data: { object: {} }
    });
    const sig = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET
    });

    const req = { headers: { 'stripe-signature': sig }, body: Buffer.from(payload) };
    const res = createMockRes();

    await stripeWebhookHandler(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { received: true });
  });

  it('ignores checkout.session.completed events without booking or plan metadata', async () => {
    const payload = JSON.stringify({
      id: 'evt_test_2',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_test_1', metadata: {} } }
    });
    const sig = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET
    });

    const req = { headers: { 'stripe-signature': sig }, body: Buffer.from(payload) };
    const res = createMockRes();

    await stripeWebhookHandler(req, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { received: true });
  });

  it('rejects connected-account webhook with invalid signature and acknowledges valid unhandled event', async () => {
    const badRes = createMockRes();
    await connectedAccountWebhookHandler(
      { headers: { 'stripe-signature': 'invalid' }, body: Buffer.from('{}') },
      badRes
    );
    assert.equal(badRes.statusCode, 400);

    const payload = JSON.stringify({
      id: 'evt_conn_1',
      type: 'balance.available',
      data: { object: {} }
    });
    const sig = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: process.env.STRIPE_WEBHOOK_SECRET_CONNECTED
    });

    const okRes = createMockRes();
    await connectedAccountWebhookHandler(
      { headers: { 'stripe-signature': sig }, body: Buffer.from(payload) },
      okRes
    );
    assert.equal(okRes.statusCode, 200);
    assert.deepEqual(okRes.body, { received: true });
  });

  it('skips duplicate checkout.session.completed side effects when payment is already Paid', async () => {
    const originalFindOneAndUpdate = Payment.findOneAndUpdate;
    const originalFindById = Payment.findById;
    const originalBookingUpdate = Booking.findByIdAndUpdate;

    let bookingUpdated = false;
    Payment.findOneAndUpdate = async () => null;
    Payment.findById = async () => ({ _id: 'pay_dup', status: 'Paid' });
    Booking.findByIdAndUpdate = async () => {
      bookingUpdated = true;
      return null;
    };

    try {
      await handleBookingPaymentEvents({
        type: 'checkout.session.completed',
        data: {
          object: {
            mode: 'payment',
            payment_intent: 'pi_dup',
            metadata: { paymentId: 'pay_dup', bookingId: 'book_dup' }
          }
        }
      });
      assert.equal(bookingUpdated, false);
    } finally {
      Payment.findOneAndUpdate = originalFindOneAndUpdate;
      Payment.findById = originalFindById;
      Booking.findByIdAndUpdate = originalBookingUpdate;
    }
  });
});
