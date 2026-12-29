import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {
  createSocketAuthMiddleware,
  canJoinChatRoom
} from '../src/core/socket/socketAuth.js';

const SECRET = 'test-socket-secret';

describe('createSocketAuthMiddleware', () => {
  const middleware = createSocketAuthMiddleware({ secret: SECRET });

  it('rejects connections with no auth token', () => {
    const socket = { handshake: { auth: {}, headers: {} }, data: {} };
    let err;
    middleware(socket, (e) => {
      err = e;
    });
    assert.match(err?.message || '', /Authentication required/);
  });

  it('rejects connections with an invalid JWT', () => {
    const socket = { handshake: { auth: { token: 'bad.jwt.value' }, headers: {} }, data: {} };
    let err;
    middleware(socket, (e) => {
      err = e;
    });
    assert.match(err?.message || '', /Invalid or expired token/);
  });

  it('binds socket.data.userId and role from a valid JWT', () => {
    const token = jwt.sign({ _id: 'user-99', role: 'USER' }, SECRET);
    const socket = { handshake: { auth: { token }, headers: {} }, data: {} };
    let err;
    middleware(socket, (e) => {
      err = e;
    });
    assert.equal(err, undefined);
    assert.equal(socket.data.userId, 'user-99');
    assert.equal(socket.data.role, 'USER');
  });

  it('accepts Bearer token from Authorization header', () => {
    const token = jwt.sign({ id: 'lender-7', role: 'LENDER' }, SECRET);
    const socket = {
      handshake: { auth: {}, headers: { authorization: `Bearer ${token}` } },
      data: {}
    };
    let err;
    middleware(socket, (e) => {
      err = e;
    });
    assert.equal(err, undefined);
    assert.equal(socket.data.userId, 'lender-7');
    assert.equal(socket.data.role, 'LENDER');
  });
});

describe('canJoinChatRoom', () => {
  it('allows admins without querying room membership', async () => {
    let queried = false;
    const allowed = await canJoinChatRoom('room-1', 'admin-1', 'ADMIN', async () => {
      queried = true;
      return false;
    });
    assert.equal(allowed, true);
    assert.equal(queried, false);
  });

  it('denies non-participants and allows participants', async () => {
    assert.equal(await canJoinChatRoom('room-1', 'stranger', 'USER', async () => null), false);
    assert.equal(await canJoinChatRoom('room-1', 'member', 'USER', async () => ({ _id: 'room-1' })), true);
    assert.equal(await canJoinChatRoom('', 'member', 'USER', async () => ({ _id: 'room-1' })), false);
  });
});
