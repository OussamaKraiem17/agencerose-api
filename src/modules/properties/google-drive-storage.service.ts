import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { google } from 'googleapis';
import { Readable } from 'stream';

export type PropertyImageFile = {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
};

@Injectable()
export class GoogleDriveStorageService {
  constructor(private readonly config: ConfigService) {}

  private getConfiguration() {
    const clientEmail = this.config.get<string>('GOOGLE_DRIVE_CLIENT_EMAIL');
    const privateKey = this.config.get<string>('GOOGLE_DRIVE_PRIVATE_KEY')?.replace(/\\n/g, '\n');
    const folderId = this.config.get<string>('GOOGLE_DRIVE_FOLDER_ID');

    if (!clientEmail || !privateKey || !folderId) {
      throw new ServiceUnavailableException('Google Drive image storage is not configured');
    }

    return { clientEmail, privateKey, folderId };
  }

  async uploadImage(propertyId: string, file: PropertyImageFile) {
    const { clientEmail, privateKey, folderId } = this.getConfiguration();
    const auth = new google.auth.GoogleAuth({
      credentials: { client_email: clientEmail, private_key: privateKey },
      scopes: ['https://www.googleapis.com/auth/drive.file'],
    });
    const drive = google.drive({ version: 'v3', auth });
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]+/g, '-');

    const created = await drive.files.create({
      supportsAllDrives: true,
      requestBody: {
        name: `${propertyId}-${Date.now()}-${safeName}`,
        parents: [folderId],
        mimeType: file.mimetype,
      },
      media: {
        mimeType: file.mimetype,
        body: Readable.from(file.buffer),
      },
      fields: 'id',
    });

    const fileId = created.data.id;
    if (!fileId) {
      throw new ServiceUnavailableException('Google Drive did not return an uploaded file ID');
    }

    try {
      await drive.permissions.create({
        fileId,
        supportsAllDrives: true,
        requestBody: { type: 'anyone', role: 'reader' },
      });
    } catch (error) {
      await drive.files.delete({ fileId, supportsAllDrives: true }).catch(() => undefined);
      throw error;
    }

    return {
      fileId,
      url: `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`,
    };
  }

  async deleteImageByUrl(url: string) {
    const fileId = new URL(url).searchParams.get('id');
    if (!fileId || !url.startsWith('https://drive.google.com/')) return;

    const { clientEmail, privateKey } = this.getConfiguration();
    const auth = new google.auth.GoogleAuth({
      credentials: { client_email: clientEmail, private_key: privateKey },
      scopes: ['https://www.googleapis.com/auth/drive.file'],
    });
    const drive = google.drive({ version: 'v3', auth });
    await drive.files.delete({ fileId, supportsAllDrives: true });
  }
}
