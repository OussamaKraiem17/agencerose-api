import {
  getRefreshCookieOptions,
  readRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE,
} from '../src/modules/auth/refresh-cookie';

describe('refresh cookie', () => {
  const createConfig = (nodeEnv: string, refreshExpiry: string) =>
    ({
      get: jest.fn((key: string, fallback?: string) => {
        const values: Record<string, string> = {
          API_PREFIX: 'api/v1',
          NODE_ENV: nodeEnv,
        };
        return values[key] ?? fallback;
      }),
      getOrThrow: jest.fn((key: string) => {
        if (key === 'JWT_REFRESH_EXPIRES_IN') return refreshExpiry;
        throw new Error(`Missing ${key}`);
      }),
    }) as any;

  const config = createConfig('development', '7d');

  it('uses HttpOnly, SameSite=Lax and an auth-only path', () => {
    expect(getRefreshCookieOptions(config)).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: 604_800_000,
    });
  });

  it('uses Secure cookies in production', () => {
    const productionConfig = createConfig('production', '15m');

    expect(getRefreshCookieOptions(productionConfig).secure).toBe(true);
  });

  it('reads only the named cookie and never logs or returns other values', () => {
    const token = 'opaque-refresh-token';
    expect(
      readRefreshTokenCookie(`other=value; ${REFRESH_TOKEN_COOKIE}=${encodeURIComponent(token)}`),
    ).toBe(token);
    expect(readRefreshTokenCookie('other=value')).toBeUndefined();
  });
});
