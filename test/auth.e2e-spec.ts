import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import * as argon2 from 'argon2';

jest.setTimeout(30000);

describe('AuthController (e2e)', () => {
  let app: INestApplication;
  let prisma: any;
  let accessSecret: string;
  let refreshSecret: string;

  const activeUser = (overrides: Record<string, unknown> = {}) => ({
    id: 'u-1',
    email: 'alice@example.com',
    phone: null,
    passwordHash: '',
    status: 'ACTIVE',
    internalRole: null,
    roles: [],
    ...overrides,
  });

  beforeAll(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      userRoleAssignment: {
        createMany: jest.fn(),
      },
      session: {
        create: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
    };
    prisma.$transaction = jest.fn(async (callback: (tx: any) => unknown) => callback(prisma));

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();

    const config = app.get(ConfigService);
    accessSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    refreshSecret = config.getOrThrow<string>('JWT_REFRESH_SECRET');
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /auth/register valide et n’expose pas passwordHash', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'u-1',
      email: 'alice@example.com',
      phone: null,
      firstName: 'Alice',
      lastName: 'Dupont',
      status: 'PENDING_VERIFICATION',
      consentMarketing: false,
      consentWhatsapp: false,
    });

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@example.com',
        password: 'Password123',
        firstName: 'Alice',
        lastName: 'Dupont',
      })
      .expect(201);

    expect(response.body).not.toHaveProperty('passwordHash');
  });

  it('POST /auth/register renvoie 409 si email existant', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'u-1', email: 'alice@example.com' });

    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@example.com',
        password: 'Password123',
        firstName: 'Alice',
        lastName: 'Dupont',
      })
      .expect(409);
  });

  it('POST /auth/register refuses client-supplied roles', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@example.com',
        password: 'Password123',
        firstName: 'Alice',
        lastName: 'Dupont',
        roles: ['AGENT'],
      })
      .expect(400);
  });

  it('POST /auth/login avec bons identifiants renvoie accessToken et refreshToken', async () => {
    const hash = await argon2.hash('Password123');
    prisma.user.findUnique.mockResolvedValue(activeUser({ passwordHash: hash }));
    prisma.session.create.mockResolvedValue({ id: 's-1' });
    prisma.user.update = jest.fn().mockResolvedValue({});

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('User-Agent', 'AuthE2E/1.0')
      .send({ email: 'alice@example.com', password: 'Password123' })
      .expect(200);

    expect(response.body).toHaveProperty('accessToken');
    expect(response.body).toHaveProperty('refreshToken');
    expect(() =>
      jwt.verify(response.body.accessToken, accessSecret),
    ).not.toThrow();
    expect(() =>
      jwt.verify(response.body.refreshToken, refreshSecret),
    ).not.toThrow();
    expect(() =>
      jwt.verify(response.body.refreshToken, accessSecret),
    ).toThrow();
    expect(prisma.session.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        refreshToken: expect.not.stringMatching(/^eyJ/),
        ipAddress: expect.any(String),
        userAgent: expect.any(String),
      }),
    });
  });

  it('POST /auth/login avec mauvais mot de passe renvoie 401', async () => {
    const hash = await argon2.hash('Password123');
    prisma.user.findUnique.mockResolvedValue(activeUser({ passwordHash: hash }));

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'WrongPassword1' })
      .expect(401);
  });

  it('POST /auth/logout sans token renvoie 401', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/logout').send({ refreshToken: 'token' }).expect(401);
  });

  it('POST /auth/logout avec token valide renvoie 200', async () => {
    const hash = await argon2.hash('Password123');
    prisma.user.findUnique.mockResolvedValue(activeUser({ passwordHash: hash }));

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'Password123' })
      .expect(200);

    const accessToken = loginResponse.body.accessToken;
    const refreshToken = loginResponse.body.refreshToken;
    const refreshTokenHash = await argon2.hash(refreshToken);

    prisma.session.findMany.mockResolvedValue([
      { id: 's-1', userId: 'u-1', refreshToken: refreshTokenHash, revokedAt: null },
    ]);

    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken })
      .expect(200);
  });

  it('POST /auth/refresh preserves current role claims', async () => {
    const passwordHash = await argon2.hash('Password123');
    prisma.user.findUnique
      .mockResolvedValueOnce(
        activeUser({
          passwordHash,
          roles: [{ role: 'OWNER' }],
        }),
      )
      .mockResolvedValueOnce(
        activeUser({
          passwordHash,
          roles: [{ role: 'OWNER' }, { role: 'AGENT' }],
        }),
      );

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'Password123' })
      .expect(200);

    const refreshToken = loginResponse.body.refreshToken;
    prisma.session.findMany.mockResolvedValue([
      {
        id: 'session-1',
        userId: 'u-1',
        refreshToken: await argon2.hash(refreshToken),
        revokedAt: null,
      },
    ]);
    prisma.session.updateMany.mockResolvedValue({ count: 1 });

    const refreshResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    const claims = jwt.decode(refreshResponse.body.accessToken) as jwt.JwtPayload;
    expect(claims.sub).toBe('u-1');
    expect(claims.roles).toEqual(['OWNER', 'AGENT']);
    expect(claims.internalRole).toBeNull();
    expect(claims.type).toBe('access');
  });

  it('POST /auth/refresh revokes every active session when a token is reused', async () => {
    const reusedToken = jwt.sign(
      { sub: 'u-1', type: 'refresh', jti: 'reused-token' },
      refreshSecret,
      { expiresIn: '7d' },
    );
    prisma.session.findMany.mockResolvedValue([
      {
        id: 'revoked-session',
        userId: 'u-1',
        refreshToken: await argon2.hash(reusedToken),
        revokedAt: new Date(),
      },
    ]);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: reusedToken })
      .expect(401);

    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
