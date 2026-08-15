import { validate } from 'class-validator';
import { RegisterDto } from '../src/modules/auth/dto/register.dto';

describe('RegisterDto', () => {
  it('rejects weak password, invalid email, and accepts a valid payload', async () => {
    const weakPasswordDto = Object.assign(new RegisterDto(), {
      email: 'alice@example.com',
      password: 'weak',
      firstName: 'Alice',
      lastName: 'Dupont',
    });

    const weakPasswordErrors = await validate(weakPasswordDto);
    expect(weakPasswordErrors.some((error) => error.property === 'password')).toBe(true);

    const invalidEmailDto = Object.assign(new RegisterDto(), {
      email: 'not-an-email',
      password: 'Password123',
      firstName: 'Alice',
      lastName: 'Dupont',
    });

    const invalidEmailErrors = await validate(invalidEmailDto);
    expect(invalidEmailErrors.some((error) => error.property === 'email')).toBe(true);

    const validDto = Object.assign(new RegisterDto(), {
      email: 'alice@example.com',
      password: 'Password123',
      firstName: 'Alice',
      lastName: 'Dupont',
      consentMarketing: true,
      consentWhatsapp: false,
    });

    const validErrors = await validate(validDto);
    expect(validErrors).toHaveLength(0);
  });
});
