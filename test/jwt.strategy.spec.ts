import { UnauthorizedException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';

describe('JwtStrategy', () => {
  let prisma: any;
  let strategy: JwtStrategy;

  beforeEach(() => {
    prisma = { user: { findUnique: jest.fn() } };
    strategy = new JwtStrategy(
      {
        getOrThrow: jest.fn((key: string) => {
          if (key === 'JWT_ACCESS_SECRET') return 'test-access-secret';
          throw new Error(`Missing ${key}`);
        }),
      } as any,
      prisma,
    );
  });

  it('loads the current account status and roles from the database', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      status: UserStatus.ACTIVE,
      deletedAt: null,
      roles: [{ role: 'CLIENT' }, { role: 'OWNER' }],
      internalRole: 'ADMIN',
    });

    await expect(
      strategy.validate({
        sub: 'user-1',
        type: 'access',
        roles: ['STALE_ROLE'],
      }),
    ).resolves.toEqual({
      userId: 'user-1',
      roles: ['CLIENT', 'OWNER'],
      internalRole: 'ADMIN',
    });
  });

  it.each([
    null,
    {
      id: 'user-1',
      status: UserStatus.SUSPENDED,
      deletedAt: null,
      roles: [],
      internalRole: null,
    },
    {
      id: 'user-1',
      status: UserStatus.DELETED,
      deletedAt: new Date(),
      roles: [],
      internalRole: null,
    },
  ])('rejects a missing, suspended or deleted account', async (user) => {
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(
      strategy.validate({ sub: 'user-1', type: 'access' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a malformed or non-access payload', async () => {
    await expect(strategy.validate({ roles: ['CLIENT'] })).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(
      strategy.validate({ sub: 'user-1', type: 'refresh' }),
    ).rejects.toThrow(UnauthorizedException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });
});
