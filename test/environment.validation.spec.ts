import { validateEnvironment } from '../src/config/environment.validation';

describe('validateEnvironment', () => {
  const validConfig = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://user:password@localhost:5432/agence_rose',
    DIRECT_URL: 'postgresql://user:password@localhost:5432/agence_rose',
    JWT_ACCESS_SECRET: 'access-secret',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_SECRET: 'refresh-secret',
    JWT_REFRESH_EXPIRES_IN: '7d',
  };

  it('accepts a complete configuration', () => {
    expect(validateEnvironment({ ...validConfig })).toEqual(validConfig);
  });

  it('rejects missing required variables', () => {
    expect(() =>
      validateEnvironment({ ...validConfig, JWT_REFRESH_SECRET: '' }),
    ).toThrow('JWT_REFRESH_SECRET');
  });

  it('rejects equal access and refresh secrets', () => {
    expect(() =>
      validateEnvironment({
        ...validConfig,
        JWT_REFRESH_SECRET: validConfig.JWT_ACCESS_SECRET,
      }),
    ).toThrow('must be different');
  });

  it('rejects malformed token expiry values', () => {
    expect(() =>
      validateEnvironment({ ...validConfig, JWT_ACCESS_EXPIRES_IN: 'soon' }),
    ).toThrow('JWT_ACCESS_EXPIRES_IN');
  });

  it('rejects placeholder secrets in production', () => {
    expect(() =>
      validateEnvironment({
        ...validConfig,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'change-me-access-secret',
      }),
    ).toThrow('placeholder');
  });

  it('requires at least one CORS origin in production', () => {
    expect(() =>
      validateEnvironment({ ...validConfig, NODE_ENV: 'production' }),
    ).toThrow('requires FRONTEND_URL');
  });

  it('accepts configured production CORS origins', () => {
    const config = {
      ...validConfig,
      NODE_ENV: 'production',
      FRONTEND_URL: 'https://agenceroserdc.com',
      CORS_ORIGINS: 'https://www.agenceroserdc.com,https://admin.agenceroserdc.com',
    };

    expect(validateEnvironment(config)).toEqual(config);
  });

  it('rejects a CORS origin containing a path', () => {
    expect(() =>
      validateEnvironment({
        ...validConfig,
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://agenceroserdc.com/app',
      }),
    ).toThrow('Invalid CORS origin');
  });

  it('rejects insecure cross-site refresh cookies', () => {
    expect(() =>
      validateEnvironment({
        ...validConfig,
        AUTH_REFRESH_COOKIE_SAME_SITE: 'none',
        AUTH_REFRESH_COOKIE_SECURE: 'false',
      }),
    ).toThrow('AUTH_REFRESH_COOKIE_SECURE');
  });

  it('requires secure refresh cookies in production', () => {
    expect(() =>
      validateEnvironment({
        ...validConfig,
        NODE_ENV: 'production',
        FRONTEND_URL: 'https://agenceroserdc.com',
        AUTH_REFRESH_COOKIE_SAME_SITE: 'lax',
        AUTH_REFRESH_COOKIE_SECURE: 'false',
      }),
    ).toThrow('must be true in production');
  });
});
