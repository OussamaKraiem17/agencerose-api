const REQUIRED_ENVIRONMENT_VARIABLES = [
  'DATABASE_URL',
  'DIRECT_URL',
  'JWT_ACCESS_SECRET',
  'JWT_ACCESS_EXPIRES_IN',
  'JWT_REFRESH_SECRET',
  'JWT_REFRESH_EXPIRES_IN',
] as const;

const DURATION_PATTERN = /^\d+(ms|s|m|h|d|w)$/;

export function validateEnvironment(config: Record<string, unknown>) {
  const missing = REQUIRED_ENVIRONMENT_VARIABLES.filter((key) => {
    const value = config[key];
    return typeof value !== 'string' || value.trim().length === 0;
  });

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const googleDriveKeys = [
    'GOOGLE_DRIVE_CLIENT_EMAIL',
    'GOOGLE_DRIVE_PRIVATE_KEY',
    'GOOGLE_DRIVE_FOLDER_ID',
  ] as const;
  const configuredGoogleDriveKeys = googleDriveKeys.filter((key) => {
    const value = config[key];
    return typeof value === 'string' && value.trim().length > 0;
  });

  if (configuredGoogleDriveKeys.length > 0 && configuredGoogleDriveKeys.length !== googleDriveKeys.length) {
    throw new Error(`Google Drive configuration requires: ${googleDriveKeys.join(', ')}`);
  }

  const r2Keys = [
    'R2_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET_NAME',
    'R2_PUBLIC_URL',
  ] as const;
  const configuredR2Keys = r2Keys.filter((key) => {
    const value = config[key];
    return typeof value === 'string' && value.trim().length > 0;
  });
  if (configuredR2Keys.length > 0 && configuredR2Keys.length !== r2Keys.length) {
    throw new Error(`Cloudflare R2 configuration requires: ${r2Keys.join(', ')}`);
  }
  if (configuredR2Keys.length === r2Keys.length) {
    try {
      const publicUrl = new URL(String(config.R2_PUBLIC_URL));
      if (!['http:', 'https:'].includes(publicUrl.protocol)) throw new Error();
      if (config.NODE_ENV === 'production' && publicUrl.protocol !== 'https:') throw new Error();
    } catch {
      throw new Error('R2_PUBLIC_URL must be a valid HTTPS URL in production');
    }
  }

  const accessSecret = String(config.JWT_ACCESS_SECRET);
  const refreshSecret = String(config.JWT_REFRESH_SECRET);

  if (accessSecret === refreshSecret) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different');
  }

  for (const key of ['JWT_ACCESS_EXPIRES_IN', 'JWT_REFRESH_EXPIRES_IN'] as const) {
    if (!DURATION_PATTERN.test(String(config[key]))) {
      throw new Error(`${key} must be a duration such as 15m or 7d`);
    }
  }

  const cookieSameSite = String(
    config.AUTH_REFRESH_COOKIE_SAME_SITE ??
      (config.NODE_ENV === 'production' ? 'none' : 'lax'),
  ).toLowerCase();
  if (!['strict', 'lax', 'none'].includes(cookieSameSite)) {
    throw new Error(
      'AUTH_REFRESH_COOKIE_SAME_SITE must be strict, lax, or none',
    );
  }

  const cookieSecure = String(
    config.AUTH_REFRESH_COOKIE_SECURE ??
      (config.NODE_ENV === 'production' || cookieSameSite === 'none'),
  ).toLowerCase();
  if (!['true', 'false'].includes(cookieSecure)) {
    throw new Error('AUTH_REFRESH_COOKIE_SECURE must be true or false');
  }
  if (config.NODE_ENV === 'production' && cookieSecure !== 'true') {
    throw new Error('AUTH_REFRESH_COOKIE_SECURE must be true in production');
  }
  if (cookieSameSite === 'none' && cookieSecure !== 'true') {
    throw new Error(
      'AUTH_REFRESH_COOKIE_SECURE must be true when SameSite is none',
    );
  }

  if (config.AUTH_REFRESH_COOKIE_DOMAIN) {
    const domain = String(config.AUTH_REFRESH_COOKIE_DOMAIN).trim();
    if (!/^\.?[a-z0-9.-]+$/i.test(domain)) {
      throw new Error('AUTH_REFRESH_COOKIE_DOMAIN must be a hostname');
    }
  }

  if (config.NODE_ENV === 'production') {
    const insecureSecrets = [accessSecret, refreshSecret].some((secret) =>
      secret.toLowerCase().startsWith('change-me'),
    );

    if (insecureSecrets) {
      throw new Error('Production JWT secrets must not use placeholder values');
    }

    const corsOrigins = [
      config.FRONTEND_URL,
      config.ADMIN_FRONTEND_URL,
      ...(typeof config.CORS_ORIGINS === 'string' ? config.CORS_ORIGINS.split(',') : []),
    ].filter((origin): origin is string => typeof origin === 'string' && origin.trim().length > 0);

    if (corsOrigins.length === 0) {
      throw new Error(
        'Production requires FRONTEND_URL, ADMIN_FRONTEND_URL, or CORS_ORIGINS',
      );
    }

    for (const origin of corsOrigins) {
      try {
        const parsed = new URL(origin.trim());
        if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== parsed.href.replace(/\/$/, '')) {
          throw new Error();
        }
      } catch {
        throw new Error(`Invalid CORS origin: ${origin.trim()}`);
      }
    }
  }

  return config;
}
