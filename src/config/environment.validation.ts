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
