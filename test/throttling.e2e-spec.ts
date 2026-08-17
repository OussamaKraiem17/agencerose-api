import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import * as request from "supertest";
import { AppModule } from "../src/app.module";
import { RATE_LIMITS } from "../src/config/rate-limit";

jest.setTimeout(30_000);

describe("API rate limiting (e2e)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix("api/v1");
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("installs the global guard and returns standard rate-limit headers", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(200);

    expect(response.headers["x-ratelimit-limit"]).toBe(
      String(RATE_LIMITS.global.limit),
    );
    expect(response.headers["x-ratelimit-remaining"]).toBeDefined();
    expect(response.headers["x-ratelimit-reset"]).toBeDefined();
  });

  it("limits login attempts by the trusted request IP and returns 429", async () => {
    for (let attempt = 0; attempt < RATE_LIMITS.auth.limit; attempt += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", `203.0.113.${attempt + 1}`)
        .send({})
        .expect(400);
    }

    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", "198.51.100.10")
      .send({})
      .expect(429);

    expect(response.headers["retry-after"]).toBeDefined();
  });

  it("does not apply the login-attempt limit to session refresh", async () => {
    for (let attempt = 0; attempt <= RATE_LIMITS.auth.limit; attempt += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/refresh")
        .send({})
        .expect(401);
    }
  });

  it("enforces the stricter public lead limit independently", async () => {
    for (
      let attempt = 0;
      attempt < RATE_LIMITS.publicLead.limit;
      attempt += 1
    ) {
      await request(app.getHttpServer())
        .post("/api/v1/crm/leads/public")
        .send({})
        .expect(400);
    }

    await request(app.getHttpServer())
      .post("/api/v1/crm/leads/public")
      .send({})
      .expect(429);
  });
});
