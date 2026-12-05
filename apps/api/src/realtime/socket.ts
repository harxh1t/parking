import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import type { Role } from '@smart-parking/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

interface SocketUser {
  sub: string;
  role: Role;
  email: string;
}

let io: Server | null = null;

export function initSocketServer(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()),
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) {
      next(new Error('Authentication required'));
      return;
    }
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as SocketUser;
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as SocketUser;
    socket.join(`user:${user.sub}`);
    logger.debug({ userId: user.sub, role: user.role }, 'Socket connected');

    socket.on('subscribe:lot', (lotId: string) => {
      if (typeof lotId === 'string' && lotId.length > 0) {
        socket.join(`lot:${lotId}`);
      }
    });

    socket.on('unsubscribe:lot', (lotId: string) => {
      if (typeof lotId === 'string' && lotId.length > 0) {
        socket.leave(`lot:${lotId}`);
      }
    });
  });

  return io;
}

export function emitLotUpdate(lotId: string, event: string, payload: unknown): void {
  io?.to(`lot:${lotId}`).emit(event, payload);
}

export function emitUserNotification(userId: string, payload: unknown): void {
  io?.to(`user:${userId}`).emit('notification:new', payload);
}
