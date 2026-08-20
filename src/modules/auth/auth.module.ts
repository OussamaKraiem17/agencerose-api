import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtStrategy } from "./strategies/jwt.strategy";
import { ACCESS_JWT_SERVICE, REFRESH_JWT_SERVICE } from "./jwt.constants";
import { EmailVerificationEmailService } from "./email-verification-email.service";

const jwtServiceProvider = (
  token: symbol,
  secretKey: string,
  expiresKey: string,
) => ({
  provide: token,
  inject: [ConfigService],
  useFactory: (configService: ConfigService) =>
    new JwtService({
      secret: configService.getOrThrow<string>(secretKey),
      signOptions: {
        expiresIn: configService.getOrThrow<string>(
          expiresKey,
        ) as JwtSignOptions["expiresIn"],
      },
    }),
});

@Module({
  imports: [ConfigModule, PassportModule.register({ defaultStrategy: "jwt" })],
  controllers: [AuthController],
  providers: [
    jwtServiceProvider(
      ACCESS_JWT_SERVICE,
      "JWT_ACCESS_SECRET",
      "JWT_ACCESS_EXPIRES_IN",
    ),
    jwtServiceProvider(
      REFRESH_JWT_SERVICE,
      "JWT_REFRESH_SECRET",
      "JWT_REFRESH_EXPIRES_IN",
    ),
    AuthService,
    EmailVerificationEmailService,
    JwtStrategy,
  ],
  exports: [AuthService, JwtStrategy],
})
export class AuthModule {}
