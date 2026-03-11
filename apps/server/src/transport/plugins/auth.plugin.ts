import fp from 'fastify-plugin';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import * as authService from '../../service/auth.service.js';
import { AppError } from '../../shared/errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: number;
    telegramId: string;
  }
}

export const authPlugin = fp(
  async (fastify: FastifyInstance) => {
    fastify.decorateRequest('userId', 0);
    fastify.decorateRequest('telegramId', '');

    fastify.addHook('preValidation', async (request: FastifyRequest, reply: FastifyReply) => {
      // Skip auth for health and auth routes
      if (
        request.url === '/health' ||
        request.url.startsWith('/auth/')
      ) {
        return;
      }

      let token: string | undefined;

      // Extract Bearer token from Authorization header
      const authHeader = request.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        token = authHeader.slice(7);
      }

      // Fallback to query param (for WebSocket)
      if (!token) {
        const queryToken = (request.query as Record<string, string>).token;
        if (queryToken) {
          token = queryToken;
        }
      }

      if (!token) {
        throw new AppError('AUTH_REQUIRED', 'Authentication required', 401);
      }

      const session = await authService.verifyToken(token);
      request.userId = session.userId;
      request.telegramId = session.telegramId;
    });
  },
  {
    name: 'auth-plugin',
    fastify: '5.x',
  },
);
