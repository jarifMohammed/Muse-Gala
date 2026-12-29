import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  adminMiddleware,
  superadminMiddleware,
  lenderMiddleware,
  adminLenderMiddleware,
  adminLenderSuperadminMiddleware,
  userLenderMiddleware
} from '../src/core/middlewares/authMiddleware.js';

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
  }
});

describe('RBAC middlewares return immediately on 403 without calling next()', () => {
  const cases = [
    { name: 'adminMiddleware', fn: adminMiddleware, allowed: ['ADMIN'], denied: ['USER', 'LENDER', 'SUPER_ADMIN'] },
    { name: 'superadminMiddleware', fn: superadminMiddleware, allowed: ['SUPER_ADMIN'], denied: ['USER', 'LENDER', 'ADMIN'] },
    { name: 'lenderMiddleware', fn: lenderMiddleware, allowed: ['LENDER'], denied: ['USER', 'ADMIN', 'SUPER_ADMIN'] },
    { name: 'userLenderMiddleware', fn: userLenderMiddleware, allowed: ['USER', 'LENDER'], denied: ['ADMIN', 'SUPER_ADMIN'] },
    { name: 'adminLenderMiddleware', fn: adminLenderMiddleware, allowed: ['ADMIN', 'LENDER'], denied: ['USER', 'SUPER_ADMIN'] },
    { name: 'adminLenderSuperadminMiddleware', fn: adminLenderSuperadminMiddleware, allowed: ['ADMIN', 'LENDER', 'SUPER_ADMIN'], denied: ['USER'] }
  ];

  for (const tc of cases) {
    it(`${tc.name} blocks unauthorized roles and never calls next`, () => {
      for (const role of tc.denied) {
        const res = createMockRes();
        let nextCalled = false;

        tc.fn({ user: { role } }, res, () => {
          nextCalled = true;
        });

        assert.equal(res.statusCode, 403, `${tc.name} should return 403 for ${role}`);
        assert.equal(nextCalled, false, `${tc.name} must NOT call next() for ${role}`);
      }
    });

    it(`${tc.name} allows authorized roles and calls next`, () => {
      for (const role of tc.allowed) {
        const res = createMockRes();
        let nextCalled = false;

        tc.fn({ user: { role } }, res, () => {
          nextCalled = true;
        });

        assert.equal(res.statusCode, 200, `${tc.name} should allow ${role}`);
        assert.equal(nextCalled, true, `${tc.name} should call next() for ${role}`);
      }
    });
  }
});
