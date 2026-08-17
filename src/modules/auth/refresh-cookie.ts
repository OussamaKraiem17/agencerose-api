import { CookieOptions } from 'express';
import { ConfigService } from '@nestjs/config';

export const REFRESH_TOKEN_COOKIE = 'agence_rose_refresh';

const DURATION_MULTIPLIERS: Record<string, number> = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
};

function durationToMilliseconds(value: string) {
  const match = /^(\d+)(ms|s|m|h|d|w)$/.exec(value);
  if (!match) {
    throw new Error('JWT_REFRESH_EXPIRES_IN must be a supported duration');
  }

  return Number(match[1]) * DURATION_MULTIPLIERS[match[2]];
}

export function getRefreshCookieOptions(
  config: ConfigService,
): CookieOptions {
  const apiPrefix = config.get<string>('API_PREFIX', 'api/v1')
    .replace(/^\/+|\/+$/g, '');

  return {
    httpOnly: true,
    secure: config.get<string>('NODE_ENV', 'development') === 'production',
    sameSite: 'lax',
    path: `/${apiPrefix}/auth`,
    maxAge: durationToMilliseconds(
      config.getOrThrow<string>('JWT_REFRESH_EXPIRES_IN'),
    ),
  };
}

export function readRefreshTokenCookie(cookieHeader?: string) {
  if (!cookieHeader) return undefined;

  for (const cookie of cookieHeader.split(';')) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;

    const name = cookie.slice(0, separator).trim();
    if (name !== REFRESH_TOKEN_COOKIE) continue;

    const value = cookie.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }

  return undefined;
}
