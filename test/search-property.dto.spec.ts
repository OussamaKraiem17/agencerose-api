import 'reflect-metadata';
import { validate } from 'class-validator';
import { SearchPropertyDto } from '../src/modules/properties/dto/search-property.dto';

describe('SearchPropertyDto', () => {
  it('defaults page to 1 when omitted', async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      limit: 20,
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(1);
  });

  it('rejects a limit greater than 100', async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      page: 1,
      limit: 101,
    });

    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'limit')).toBe(true);
  });

  it('accepts limit equal to 100', async () => {
    const dto = Object.assign(new SearchPropertyDto(), {
      page: 2,
      limit: 100,
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });
});
