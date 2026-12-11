import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

import type { ServerConfig } from './configService.js';

export interface AuthenticatedRequest extends Request {
  clientId?: string;
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function extractAccessToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const customHeader = req.headers['x-app-token'];
  if (typeof customHeader === 'string') {
    return customHeader.trim();
  }
  return '';
}

export function resolveClientId(req: Request): string {
  const headerId = req.headers['x-client-id'];
  if (typeof headerId === 'string' && headerId.trim().length >= 4) {
    return headerId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  }
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || 'anonymous';
  return `ip_${crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 16)}`;
}

export function createAuthMiddleware(config: ServerConfig) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const providedToken = extractAccessToken(req);

    // Explicitly block anyone trying to forward a Gemini API key as client auth.
    if (
      providedToken.startsWith('AIza') ||
      (config.geminiApiKey && providedToken === config.geminiApiKey)
    ) {
      res.status(403).json({
        error:
          'Security policy violation: never send a GEMINI_API_KEY from the mobile app. Use APP_ACCESS_TOKEN instead.',
      });
      return;
    }

    if (config.appAccessToken) {
      if (
        !providedToken ||
        !timingSafeCompare(providedToken, config.appAccessToken)
      ) {
        res.status(401).json({
          error:
            'Unauthorized: valid App Access Token is required in Profile > AI Backend Settings.',
        });
        return;
      }
    } else if (!config.allowLocalDevNoAuth) {
      res.status(503).json({
        error:
          'Backend authentication is not configured. Set APP_ACCESS_TOKEN in server/.env (or ALLOW_LOCAL_DEV_NO_AUTH=true for isolated local testing).',
      });
      return;
    }

    req.clientId = resolveClientId(req);
    next();
  };
}
