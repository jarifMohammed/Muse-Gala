import jwt from 'jsonwebtoken';
import { accessTokenSecrete } from '../config/config.js';
import { ChatRoom } from '../../entities/message/chatRoom.model.js';

export const createSocketAuthMiddleware = ({
  secret = accessTokenSecrete,
  verify = jwt.verify
} = {}) => {
  return (socket, next) => {
    const authToken = socket.handshake?.auth?.token;
    const header = socket.handshake?.headers?.authorization;
    const token =
      authToken || (header?.startsWith('Bearer ') ? header.slice(7) : null);

    if (!token) {
      return next(new Error('Authentication required'));
    }

    if (!secret) {
      return next(new Error('Socket authentication misconfigured'));
    }

    try {
      const decoded = verify(token, secret);
      const userId = decoded?._id || decoded?.id;
      if (!userId) {
        return next(new Error('Invalid token payload'));
      }

      socket.data.userId = userId.toString();
      socket.data.role = decoded.role;
      return next();
    } catch {
      return next(new Error('Invalid or expired token'));
    }
  };
};

export const canJoinChatRoom = async (
  roomId,
  userId,
  role,
  roomLookup = (id, uid) =>
    ChatRoom.exists({
      $or: [{ _id: id }, { bookingId: id }],
      participants: uid
    })
) => {
  if (!roomId || !userId) return false;
  if (role === 'ADMIN' || role === 'SUPER_ADMIN') return true;
  const allowed = await roomLookup(roomId, userId);
  return Boolean(allowed);
};
