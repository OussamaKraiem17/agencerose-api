import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

export type JwtUser = {
  userId: string;
  roles: string[];
  internalRole?: string | null;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: any): Promise<JwtUser> {
    const userId = payload?.userId ?? payload?.sub;
    if (!userId || payload?.type !== 'access') {
      throw new UnauthorizedException('Invalid JWT payload');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        internalRole: true,
        roles: { select: { role: true } },
      },
    });

    if (
      !user ||
      user.deletedAt ||
      user.status === UserStatus.SUSPENDED ||
      user.status === UserStatus.DELETED
    ) {
      throw new UnauthorizedException('User account is unavailable');
    }

    return {
      userId: user.id,
      roles: Array.isArray(user.roles)
        ? user.roles.map((entry) => entry.role)
        : [],
      internalRole: user.internalRole ?? null,
    };
  }
}
