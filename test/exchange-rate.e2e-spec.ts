import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import * as jwt from 'jsonwebtoken';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(30000);

describe('ExchangeRateController (e2e)', () => {
  let app: INestApplication;
  let prisma: any;
  let accessSecret: string;

  beforeAll(async () => {
    prisma = {
      exchangeRate: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      session: {
        create: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.setGlobalPrefix('api/v1');
    await app.init();
    accessSecret = app.get(ConfigService).getOrThrow<string>('JWT_ACCESS_SECRET');
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /exchange-rates/latest sans taux publié renvoie 404 avec message explicite', async () => {
    prisma.exchangeRate.findFirst.mockResolvedValue(null);

    const response = await request(app.getHttpServer())
      .get('/api/v1/exchange-rates/latest')
      .query({ from: 'USD', to: 'CDF' })
      .expect(404);

    expect(response.body.message).toContain('No exchange rate available for USD to CDF');
  });

  it('POST /exchange-rates par un compte non ADMIN/FINANCE renvoie 403', async () => {
    const payload = {
      userId: 'u-1',
      roles: ['OWNER'],
      internalRole: null,
      type: 'access',
    };
    const token = jwt.sign(payload, accessSecret, { expiresIn: '15m' });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u-1',
      status: 'ACTIVE',
      deletedAt: null,
      internalRole: null,
      roles: [{ role: 'OWNER' }],
    });

    await request(app.getHttpServer())
      .post('/api/v1/exchange-rates')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fromCurrency: 'USD',
        toCurrency: 'CDF',
        rate: 2500,
        source: 'BOU',
      })
      .expect(403);
  });

  it('POST /exchange-rates accepts an ADMIN token issued by login', async () => {
    const passwordHash = await argon2.hash('Password123');
    prisma.user.findUnique.mockResolvedValue({
      id: 'admin-1',
      email: 'admin@example.com',
      phone: null,
      passwordHash,
      status: 'ACTIVE',
      internalRole: 'ADMIN',
      roles: [{ role: 'CLIENT' }],
    });
    prisma.session.create.mockResolvedValue({ id: 'admin-session' });
    prisma.exchangeRate.create.mockResolvedValue({
      id: 'rate-1',
      fromCurrency: 'USD',
      toCurrency: 'CDF',
      rate: 2500,
      source: 'BOU',
      effectiveDate: new Date('2026-08-06T00:00:00.000Z'),
    });

    const loginResponse = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'Password123' })
      .expect(200);

    const response = await request(app.getHttpServer())
      .post('/api/v1/exchange-rates')
      .set('Authorization', `Bearer ${loginResponse.body.accessToken}`)
      .send({
        fromCurrency: 'USD',
        toCurrency: 'CDF',
        rate: 2500,
        source: 'BOU',
      })
      .expect(201);

    expect(response.body).toEqual({
      id: 'rate-1',
      fromCurrency: 'USD',
      toCurrency: 'CDF',
      rate: 2500,
      source: 'BOU',
      effectiveDate: '2026-08-06T00:00:00.000Z',
    });
  });
});
