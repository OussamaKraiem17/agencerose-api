import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private getRequestMetadata(req: any) {
    return {
      ipAddress: req.ip ?? req.socket?.remoteAddress ?? null,
      userAgent:
        typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : null,
    };
  }

  @Post('register')
  @ApiOperation({ summary: 'Register a new user' })
  async register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  @ApiOperation({ summary: 'Login and receive access and refresh tokens' })
  @HttpCode(HttpStatus.OK)
  async login(@Req() req: any, @Body() dto: LoginDto) {
    return this.authService.login(dto, this.getRequestMetadata(req));
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refresh JWT tokens using a refresh token' })
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: any, @Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto.refreshToken, this.getRequestMetadata(req));
  }

  @Post('logout')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Logout the current user by revoking the refresh token' })
  @HttpCode(HttpStatus.OK)
  async logout(@Body() dto: RefreshTokenDto) {
    await this.authService.logout(dto.refreshToken);
  }
}
