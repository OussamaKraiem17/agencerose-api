import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  ForbiddenException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { RATE_LIMITS } from "../../config/rate-limit";
import { getTrustedOrigins } from "../../config/trusted-origins";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { RegisterDto } from "./dto/register.dto";
import { ResendVerificationDto } from "./dto/resend-verification.dto";
import { VerifyEmailDto } from "./dto/verify-email.dto";
import {
  getRefreshCookieOptions,
  readRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE,
} from "./refresh-cookie";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  private getRequestMetadata(req: any) {
    return {
      ipAddress: req.ip ?? req.socket?.remoteAddress ?? null,
      userAgent:
        typeof req.headers?.["user-agent"] === "string"
          ? req.headers["user-agent"]
          : null,
    };
  }

  private getRefreshToken(req: Request, dto: RefreshTokenDto) {
    const token =
      readRefreshTokenCookie(req.headers.cookie) ?? dto.refreshToken;

    if (!token) {
      throw new UnauthorizedException("Refresh token is required");
    }

    return token;
  }

  private assertTrustedBrowserOrigin(req: Request) {
    const origin = req.headers.origin?.replace(/\/$/, "");
    if (!origin) return;

    const allowedOrigins = getTrustedOrigins(
      this.config.get<string>("NODE_ENV", "development"),
      this.config.get<string>("FRONTEND_URL"),
      this.config.get<string>("ADMIN_FRONTEND_URL"),
      this.config.get<string>("CORS_ORIGINS", ""),
    );

    if (!allowedOrigins.has(origin)) {
      throw new ForbiddenException(
        "Origin is not allowed for cookie authentication",
      );
    }
  }

  private shouldPreserveRefreshCookie(error: unknown) {
    if (!(error instanceof UnauthorizedException)) return false;
    const response = error.getResponse();
    return (
      typeof response === "object" &&
      response !== null &&
      "code" in response &&
      response.code === "REFRESH_TOKEN_ROTATED"
    );
  }

  private setRefreshCookie(res: Response, refreshToken: string) {
    res.cookie(
      REFRESH_TOKEN_COOKIE,
      refreshToken,
      getRefreshCookieOptions(this.config),
    );
  }

  private clearRefreshCookie(res: Response) {
    const { maxAge: _maxAge, ...options } = getRefreshCookieOptions(
      this.config,
    );
    res.clearCookie(REFRESH_TOKEN_COOKIE, options);
  }

  private authResponse(tokens: { accessToken: string; refreshToken: string }) {
    if (this.config.get<string>("AUTH_LEGACY_REFRESH_BODY") === "true") {
      return tokens;
    }

    return { accessToken: tokens.accessToken };
  }

  @Post("register")
  @Throttle({ default: RATE_LIMITS.auth })
  @ApiOperation({ summary: "Register a new user" })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post("verify-email")
  @Throttle({ default: RATE_LIMITS.auth })
  @ApiOperation({ summary: "Verify a new user's email with a 6-digit code" })
  @HttpCode(HttpStatus.OK)
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto);
  }

  @Post("resend-verification")
  @Throttle({ default: RATE_LIMITS.auth })
  @ApiOperation({ summary: "Send a new email verification code" })
  @HttpCode(HttpStatus.OK)
  async resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerificationCode(dto.email);
  }

  @Post("login")
  @Throttle({ default: RATE_LIMITS.auth })
  @ApiOperation({ summary: "Login and receive access and refresh tokens" })
  @HttpCode(HttpStatus.OK)
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: LoginDto,
  ) {
    const tokens = await this.authService.login(
      dto,
      this.getRequestMetadata(req),
    );
    this.setRefreshCookie(res, tokens.refreshToken);
    return this.authResponse(tokens);
  }

  @Post("refresh")
  @Throttle({ default: RATE_LIMITS.refresh })
  @ApiOperation({ summary: "Refresh JWT tokens using a refresh token" })
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: RefreshTokenDto,
  ) {
    try {
      this.assertTrustedBrowserOrigin(req);
      const tokens = await this.authService.refresh(
        this.getRefreshToken(req, dto),
        this.getRequestMetadata(req),
      );
      this.setRefreshCookie(res, tokens.refreshToken);
      return this.authResponse(tokens);
    } catch (error) {
      if (!this.shouldPreserveRefreshCookie(error)) {
        this.clearRefreshCookie(res);
      }
      throw error;
    }
  }

  @Post("logout")
  @ApiOperation({
    summary: "Logout the current user by revoking the refresh token",
  })
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: RefreshTokenDto,
  ) {
    try {
      this.assertTrustedBrowserOrigin(req);
      await this.authService.logout(this.getRefreshToken(req, dto));
    } finally {
      this.clearRefreshCookie(res);
    }
  }
}
