import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_mock_key';
process.env.FRONTEND_URL = 'https://musegala.test';

const { Booking } = await import('../src/entities/booking/booking.model.js');
const { default: Payment } = await import('../src/entities/Payment/Booking/payment.model.js');
const { createBookingPaymentService } = await import(
  '../src/entities/Payment/Booking/payment.service.js'
);

describe('createBookingPaymentService', () => {
  const originalBookingFindById = Booking.findById;
  const originalPaymentFindOne = Payment.findOne;
  const originalPaymentCreate = Payment.create;

  afterEach(() => {
    Booking.findById = originalBookingFindById;
    Payment.findOne = originalPaymentFindOne;
    Payment.create = originalPaymentCreate;
  });

  it('throws when booking does not exist', async () => {
    Booking.findById = () => ({ populate: async () => null });

    await assert.rejects(
      () => createBookingPaymentService({ bookingId: 'missing', customerId: 'c1' }),
      /Booking not found/
    );
  });

  it('throws when booking is already paid', async () => {
    Booking.findById = () => ({ populate: async () => ({ paymentStatus: 'Paid' }) });

    await assert.rejects(
      () => createBookingPaymentService({ bookingId: 'b1', customerId: 'c1' }),
      /Booking already paid/
    );
  });

  it('reuses existing Pending payment and passes payment._id as Stripe idempotencyKey', async () => {
    let saved = false;
    let createPaymentCalled = false;
    let capturedPayload = null;
    let capturedOptions = null;

    const existingPayment = {
      _id: 'pay_67890',
      stripe: {},
      save: async () => {
        saved = true;
      }
    };

    Booking.findById = () => ({
      populate: async () => ({
        _id: 'book_12345',
        paymentStatus: 'Pending',
        totalAmount: 19.99,
        rentalStartDate: new Date('2026-07-01T00:00:00.000Z'),
        rentalEndDate: new Date('2026-07-05T00:00:00.000Z'),
        customer: { _id: 'cust_1', email: 'renter@example.com' },
        lender: { _id: 'lend_1' },
        listing: { _id: 'list_1' }
      })
    });

    Payment.findOne = async () => existingPayment;
    Payment.create = async () => {
      createPaymentCalled = true;
      return null;
    };

    const mockStripe = {
      checkout: {
        sessions: {
          create: async (payload, options) => {
            capturedPayload = payload;
            capturedOptions = options;
            return { id: 'cs_test_999', url: 'https://checkout.stripe.test/cs_test_999' };
          }
        }
      }
    };

    const url = await createBookingPaymentService(
      { bookingId: 'book_12345', customerId: 'cust_1' },
      mockStripe
    );

    assert.equal(url, 'https://checkout.stripe.test/cs_test_999');
    assert.equal(createPaymentCalled, false);
    assert.deepEqual(capturedOptions, { idempotencyKey: 'pay_67890' });
    assert.equal(capturedPayload.line_items[0].price_data.currency, 'aud');
    assert.equal(capturedPayload.line_items[0].price_data.unit_amount, 1999);
    assert.deepEqual(capturedPayload.metadata, {
      paymentId: 'pay_67890',
      bookingId: 'book_12345'
    });
    assert.equal(existingPayment.stripe.checkoutSessionId, 'cs_test_999');
    assert.equal(existingPayment.stripe.idempotencyKey, 'pay_67890');
    assert.equal(saved, true);
  });
});
