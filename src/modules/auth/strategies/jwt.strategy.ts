import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

export type JwtUser = {
  userId: string;
  roles: string[];
  internalRole?: string | null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  validate(payload: any): JwtUser {
    const userId = payload?.userId ?? payload?.sub;
    if (!userId) {
      throw new UnauthorizedException('Invalid JWT payload');
    }

    return {
      userId,
      roles: Array.isArray(payload.roles) ? payload.roles : [],
      internalRole: payload.internalRole ?? null,
    };
  }
}
