const DEVELOPMENT_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:8080",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "http://127.0.0.1:5175",
  "http://127.0.0.1:8080",
];

export function getTrustedOrigins(
  nodeEnv: string,
  frontendUrl?: string,
  adminFrontendUrl?: string,
  corsOrigins = "",
) {
  const configuredOrigins = [
    frontendUrl,
    adminFrontendUrl,
    ...corsOrigins.split(","),
  ];

  return new Set(
    [
      ...configuredOrigins,
      ...(nodeEnv === "production" ? [] : DEVELOPMENT_ORIGINS),
    ]
      .filter((origin): origin is string => Boolean(origin?.trim()))
      .map((origin) => origin.trim().replace(/\/$/, "")),
  );
}
