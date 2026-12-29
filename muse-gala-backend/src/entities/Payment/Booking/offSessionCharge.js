import Stripe from 'stripe';
import Payment from './payment.model.js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export const chargeUserOffSession = async (
  { user, amount, reason, disputeId },
  stripeClient = stripe
) => {
  if (!user?.stripeCustomerId) throw new Error('User has no saved payment method');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Charge amount must be positive');

  // Get default payment method
  const paymentMethods = await stripeClient.paymentMethods.list({
    customer: user.stripeCustomerId,
    type: 'card',
  });
  if (!paymentMethods.data.length) throw new Error('No payment method found for user');

  const paymentMethod = paymentMethods.data[0].id;
  const amountCents = Math.round(amount * 100);

  // Persist Pending Payment first so its immutable ID serves as the Stripe idempotency key.
  const payment = await Payment.create({
    type: 'dispute',
    customerId: user._id,
    amount,
    currency: 'aud',
    status: 'Pending',
    stripe: {},
    metadata: {
      disputeId,
      reason,
    },
  });

  const idempotencyKey = payment._id.toString();

  try {
    const paymentIntent = await stripeClient.paymentIntents.create(
      {
        amount: amountCents,
        currency: 'aud',
        customer: user.stripeCustomerId,
        payment_method: paymentMethod,
        off_session: true,
        confirm: true,
        description: `Dispute charge: ${reason}`,
        metadata: {
          paymentId: idempotencyKey,
          disputeId,
          userId: user._id.toString(),
          reason,
        },
      },
      { idempotencyKey }
    );

    payment.status = paymentIntent.status === 'succeeded' ? 'Paid' : 'Failed';
    payment.stripe = {
      paymentIntentId: paymentIntent.id,
      idempotencyKey,
    };
    await payment.save();

    return paymentIntent;
  } catch (err) {
    payment.status = 'Failed';
    payment.stripe = { idempotencyKey };
    await payment.save();
    throw err;
  }
};
