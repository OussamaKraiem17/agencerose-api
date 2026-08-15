import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(30000);

describe('DiscoveryController (e2e)', () => {
  let app: INestApplication;
  let prisma: any;

  beforeAll(async () => {
    prisma = {
      property: {
        findMany: jest.fn().mockImplementation(async (args: any) => {
          const where = args?.where ?? {};
          if (where.commune === 'Gombe') {
            return [
              { province: 'Kinshasa', city: 'Kinshasa', commune: 'Gombe', neighborhood: 'Makala' },
              { province: 'Kinshasa', city: 'Kinshasa', commune: 'Gombe', neighborhood: 'Makala' },
              { province: 'Kinshasa', city: 'Kinshasa', commune: 'Gombe', neighborhood: 'Bandalungwa' },
            ];
          }
          if (where.neighborhood) {
            return [{ neighborhood: where.neighborhood }];
          }
          return [];
        }),
        groupBy: jest.fn().mockResolvedValue([]),
      },
      agency: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      program: {
        findMany: jest.fn().mockResolvedValue([]),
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /discovery/homepage renvoie les 6 clés attendues avec des tableaux', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/discovery/homepage')
      .expect(200);

    expect(response.body).toEqual({
      featured: expect.any(Array),
      newest: expect.any(Array),
      verified: expect.any(Array),
      neighborhoods: expect.any(Array),
      agencies: expect.any(Array),
      newPrograms: expect.any(Array),
    });
  });

  it('GET /discovery/homepage?limit=999 est plafonné à la limite maximale', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/discovery/homepage')
      .query({ limit: 999 })
      .expect(200);

    expect(response.body.featured.length).toBeLessThanOrEqual(20);
    expect(response.body.newest.length).toBeLessThanOrEqual(20);
    expect(response.body.verified.length).toBeLessThanOrEqual(20);
    expect(response.body.neighborhoods.length).toBeLessThanOrEqual(20);
    expect(response.body.agencies.length).toBeLessThanOrEqual(20);
    expect(response.body.newPrograms.length).toBeLessThanOrEqual(20);
  });

  it('GET /discovery/locations?level=inconnu renvoie 400 au lieu d une erreur 500', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/discovery/locations')
      .query({ level: 'inconnu' })
      .expect(400);
  });

  it('GET /discovery/locations?level=commune&parent=Gombe renvoie uniquement les quartiers associés à cette commune', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/discovery/locations')
      .query({ level: 'neighborhood', parent: 'Gombe' })
      .expect(200);

    expect(response.body).toEqual(['Bandalungwa', 'Makala']);
  });
});
