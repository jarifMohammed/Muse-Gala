import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateFees } from '../src/lib/priceUtils.js';

describe('calculateFees', () => {
  const listing = { price4Day: 120, price8Day: 200 };

  it('calculates 4-day shipping rental with insurance and 10% commission on base price only', () => {
    const result = calculateFees({
      listing,
      rentalDurationDays: 4,
      deliveryMethod: 'Shipping',
      insuranceOptIn: true
    });

    assert.deepEqual(result, {
      baseRentalPrice: 120,
      insuranceFee: 5,
      shippingFee: 15,
      pickupBookingFee: 0,
      totalAmount: 140,
      platformCommissionRate: 0.1,
      platformCommissionAmount: 12,
      lenderEarnings: 128
    });
  });

  it('calculates 8-day pickup rental without insurance', () => {
    const result = calculateFees({
      listing,
      rentalDurationDays: 8,
      deliveryMethod: 'Pickup',
      insuranceOptIn: false
    });

    assert.deepEqual(result, {
      baseRentalPrice: 200,
      insuranceFee: 0,
      shippingFee: 0,
      pickupBookingFee: 10,
      totalAmount: 210,
      platformCommissionRate: 0.1,
      platformCommissionAmount: 20,
      lenderEarnings: 190
    });
  });

  it('rounds fractional commission and keeps lenderEarnings + commission equal to totalAmount', () => {
    const result = calculateFees({
      listing: { price4Day: 99.95, price8Day: 159.95 },
      rentalDurationDays: 4,
      deliveryMethod: 'Shipping',
      insuranceOptIn: false
    });

    assert.equal(result.platformCommissionAmount, 10);
    assert.equal(
      Number((result.lenderEarnings + result.platformCommissionAmount).toFixed(2)),
      result.totalAmount
    );
  });
});
