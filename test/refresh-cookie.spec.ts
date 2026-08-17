import {
  getRefreshCookieOptions,
  readRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE,
} from '../src/modules/auth/refresh-cookie';

describe('refresh cookie', () => {
  const createConfig = (
    nodeEnv: string,
    refreshExpiry: string,
    overrides: Record<string, string> = {},
  ) =>
    ({
      get: jest.fn((key: string, fallback?: string) => {
        const values: Record<string, string> = {
          API_PREFIX: 'api/v1',
          NODE_ENV: nodeEnv,
          ...overrides,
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

    expect(getRefreshCookieOptions(productionConfig)).toMatchObject({
      secure: true,
      sameSite: 'none',
    });
  });

  it('supports an explicit same-site production deployment and cookie domain', () => {
    const productionConfig = createConfig('production', '7d', {
      AUTH_REFRESH_COOKIE_SAME_SITE: 'lax',
      AUTH_REFRESH_COOKIE_DOMAIN: '.agenceroserdc.com',
    });

    expect(getRefreshCookieOptions(productionConfig)).toMatchObject({
      secure: true,
      sameSite: 'lax',
      domain: '.agenceroserdc.com',
    });
  });

  it('rejects an insecure SameSite=None cookie', () => {
    const invalidConfig = createConfig('development', '7d', {
      AUTH_REFRESH_COOKIE_SAME_SITE: 'none',
      AUTH_REFRESH_COOKIE_SECURE: 'false',
    });

    expect(() => getRefreshCookieOptions(invalidConfig)).toThrow(
      'AUTH_REFRESH_COOKIE_SECURE',
    );
  });

  it('reads only the named cookie and never logs or returns other values', () => {
    const token = 'opaque-refresh-token';
    expect(
      readRefreshTokenCookie(`other=value; ${REFRESH_TOKEN_COOKIE}=${encodeURIComponent(token)}`),
    ).toBe(token);
    expect(readRefreshTokenCookie('other=value')).toBeUndefined();
  });
});
