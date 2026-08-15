import { UnauthorizedException } from '@nestjs/common';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';

describe('JwtStrategy', () => {
  const strategy = new JwtStrategy({
    getOrThrow: jest.fn((key: string) => {
      if (key === 'JWT_ACCESS_SECRET') return 'test-access-secret';
      throw new Error(`Missing ${key}`);
    }),
  } as any);

  it('returns the expected payload for a valid token', () => {
    const payload = {
      userId: 'user-1',
      roles: ['CLIENT', 'OWNER'],
      internalRole: 'ADMIN',
    };

    expect(strategy.validate(payload)).toEqual({
      userId: 'user-1',
      roles: ['CLIENT', 'OWNER'],
      internalRole: 'ADMIN',
    });
  });

  it('throws when the payload has no userId', () => {
    expect(() => strategy.validate({ roles: ['CLIENT'] })).toThrow(UnauthorizedException);
  });
});
