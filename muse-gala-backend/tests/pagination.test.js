import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createFilter, createPaginationInfo } from '../src/lib/pagination.js';

describe('createFilter', () => {
  it('allows ADMIN to filter by lenderId, customerId, and dressId', () => {
    const filter = createFilter(
      { lenderId: 'l1', customerId: 'c1', dressId: 'd1' },
      'ADMIN'
    );

    assert.deepEqual(filter, { lenderId: 'l1', customerId: 'c1', dressId: 'd1' });
  });

  it('prevents LENDER from overriding lenderId and prevents USER from overriding customerId/lenderId', () => {
    const lenderFilter = createFilter(
      { lenderId: 'spoof-lender', customerId: 'c1', dressId: 'd1' },
      'LENDER'
    );
    assert.deepEqual(lenderFilter, { customerId: 'c1', dressId: 'd1' });

    const userFilter = createFilter(
      { lenderId: 'spoof-lender', customerId: 'spoof-customer', dressId: 'd1' },
      'USER'
    );
    assert.deepEqual(userFilter, { dressId: 'd1' });
  });

  it('builds case-insensitive regex search across catalog fields', () => {
    const filter = createFilter({ search: 'silk' }, 'USER');
    assert.equal(Array.isArray(filter.$or), true);
    assert.equal(filter.$or.length, 4);
    assert.deepEqual(filter.$or[0], { dressName: { $regex: 'silk', $options: 'i' } });
  });

  it('creates an exclusive one-day createdAt range for date filters', () => {
    const filter = createFilter({ date: '2026-03-10' }, 'ADMIN');
    assert.ok(filter.createdAt.$gte instanceof Date);
    assert.ok(filter.createdAt.$lt instanceof Date);
    const diffHours = (filter.createdAt.$lt - filter.createdAt.$gte) / (1000 * 3600);
    assert.equal(diffHours, 24);
  });
});

describe('createPaginationInfo', () => {
  it('computes accurate boundary flags', () => {
    assert.deepEqual(createPaginationInfo(1, 10, 25), {
      currentPage: 1,
      totalPages: 3,
      totalData: 25,
      hasNextPage: true,
      hasPrevPage: false
    });

    assert.deepEqual(createPaginationInfo(3, 10, 25), {
      currentPage: 3,
      totalPages: 3,
      totalData: 25,
      hasNextPage: false,
      hasPrevPage: true
    });
  });
});
