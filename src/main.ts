import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { getTrustedProxyCidrs } from './config/trusted-proxy';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const nodeEnv = config.get<string>('NODE_ENV', 'development');
  const configuredOrigins = [
    config.get<string>('FRONTEND_URL'),
    config.get<string>('ADMIN_FRONTEND_URL'),
    ...(config.get<string>('CORS_ORIGINS', '').split(',')),
  ];
  const developmentOrigins =
    nodeEnv === 'production'
      ? []
      : [
          'http://localhost:5173',
          'http://localhost:5174',
          'http://localhost:5175',
          'http://localhost:8080',
          'http://127.0.0.1:5173',
          'http://127.0.0.1:5174',
          'http://127.0.0.1:5175',
          'http://127.0.0.1:8080',
        ];
  const allowedOrigins = new Set(
    [...configuredOrigins, ...developmentOrigins]
      .filter((origin): origin is string => Boolean(origin?.trim()))
      .map((origin) => origin.trim().replace(/\/$/, '')),
  );

  const trustedProxyCidrs = getTrustedProxyCidrs(
    config.get<string>('TRUSTED_PROXY_CIDRS'),
  );
  if (trustedProxyCidrs) {
    app.getHttpAdapter().getInstance().set('trust proxy', trustedProxyCidrs);
  }

  app.use(helmet());
  app.enableCors({
    origin: (origin, callback) => {
      // Requests without an Origin header include server-to-server calls and health checks.
      if (!origin || allowedOrigins.has(origin.replace(/\/$/, ''))) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept'],
    credentials: true,
    maxAge: 86400,
    optionsSuccessStatus: 204,
  });

  app.setGlobalPrefix(config.get<string>('API_PREFIX', 'api/v1'));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Agence Rose API')
    .setDescription(
      'API de la plateforme immobiliere Agence Rose (portail public, espaces partenaires, CRM)',
    )
    .setVersion('0.1')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  const port = config.get<number>('PORT', 3000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Agence Rose API demarree sur le port ${port}`);
}

bootstrap();
