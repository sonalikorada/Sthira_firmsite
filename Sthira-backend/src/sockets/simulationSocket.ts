import { Server as HttpServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import { env } from '../config/env';
import { verifyAuthToken, AuthTokenPayload } from '../utils/auth';
import {
  attachSocketServer,
  setSimulationThrottle,
  setSimulationSpeed
} from '../services/simulationRunner';

declare module 'socket.io' {
  interface Socket {
    user?: AuthTokenPayload;
  }
}

export function initSockets(httpServer: HttpServer): SocketServer {
  const io = new SocketServer(httpServer, {
    cors: {
      origin: env.clientUrl,
      credentials: true
    }
  });

  // Authenticate socket connections via HTTP-only cookie or handshake auth token
  io.use((socket, next) => {
    try {
      const rawCookies = socket.handshake.headers.cookie || '';
      let token: string | undefined;

      // Lightweight cookie parsing without extra dependency
      rawCookies.split(';').forEach((part) => {
        const idx = part.indexOf('=');
        if (idx > -1) {
          const k = part.slice(0, idx).trim();
          const v = part.slice(idx + 1).trim();
          if (k === env.cookieName) token = decodeURIComponent(v);
        }
      });

      if (!token && typeof socket.handshake.auth?.token === 'string') {
        token = socket.handshake.auth.token;
      }

      if (!token) {
        return next(new Error('Authentication required for telemetry socket.'));
      }

      socket.user = verifyAuthToken(token);
      next();
    } catch {
      next(new Error('Invalid or expired socket session token.'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('mission:join', (missionId: string) => {
      if (typeof missionId === 'string' && missionId.length > 0) {
        socket.join(`mission:${missionId}`);
        socket.emit('mission:joined', { missionId });
      }
    });

    socket.on('mission:leave', (missionId: string) => {
      if (typeof missionId === 'string' && missionId.length > 0) {
        socket.leave(`mission:${missionId}`);
      }
    });

    socket.on('simulation:throttle', (payload: { simulationId?: string; throttle?: number }) => {
      if (!socket.user || socket.user.role === 'Viewer') return;
      if (payload?.simulationId && typeof payload.throttle === 'number') {
        setSimulationThrottle(payload.simulationId, payload.throttle);
      }
    });

    socket.on('simulation:speed', (payload: { simulationId?: string; speed?: number }) => {
      if (!socket.user || socket.user.role === 'Viewer') return;
      if (payload?.simulationId && typeof payload.speed === 'number') {
        setSimulationSpeed(payload.simulationId, payload.speed);
      }
    });
  });

  attachSocketServer(io);
  return io;
}
