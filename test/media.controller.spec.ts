import { BadRequestException } from '@nestjs/common';
import {
  MAX_PROPERTY_MEDIA_FILES,
  PROPERTY_MEDIA_UPLOAD_OPTIONS,
} from '../src/modules/properties/media.controller';

describe('MediaController upload configuration', () => {
  it('limits the number and size of uploaded property images', () => {
    expect(MAX_PROPERTY_MEDIA_FILES).toBe(10);
    expect(PROPERTY_MEDIA_UPLOAD_OPTIONS.limits).toEqual(
      expect.objectContaining({
        files: 10,
        fileSize: 10 * 1024 * 1024,
      }),
    );
  });

  it('accepts supported image MIME types and rejects other files', () => {
    const filter = PROPERTY_MEDIA_UPLOAD_OPTIONS.fileFilter;
    expect(filter).toBeDefined();
    type UploadFile = Parameters<NonNullable<typeof filter>>[1];

    const accepted = jest.fn();
    filter!({} as never, { mimetype: 'image/webp' } as UploadFile, accepted);
    expect(accepted).toHaveBeenCalledWith(null, true);

    const rejected = jest.fn();
    filter!({} as never, { mimetype: 'application/pdf' } as UploadFile, rejected);
    expect(rejected).toHaveBeenCalledWith(expect.any(BadRequestException), false);
  });
});
