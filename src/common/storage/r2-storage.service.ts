import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

export type ImageFile = {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size: number;
};

@Injectable()
export class R2StorageService {
  private client?: S3Client;
  private clientKey?: string;

  constructor(private readonly config: ConfigService) {}

  private getConfiguration() {
    const accountId = this.config.get<string>('R2_ACCOUNT_ID')?.trim();
    const accessKeyId = this.config.get<string>('R2_ACCESS_KEY_ID')?.trim();
    const secretAccessKey = this.config.get<string>('R2_SECRET_ACCESS_KEY')?.trim();
    const bucket = this.config.get<string>('R2_BUCKET_NAME')?.trim();
    const publicUrl = this.config.get<string>('R2_PUBLIC_URL')?.trim().replace(/\/+$/, '');

    if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) {
      throw new ServiceUnavailableException('Cloudflare R2 image storage is not configured');
    }

    try {
      const parsed = new URL(publicUrl);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
    } catch {
      throw new ServiceUnavailableException('R2_PUBLIC_URL must be a valid HTTP(S) URL');
    }

    return {
      accountId,
      accessKeyId,
      secretAccessKey,
      bucket,
      publicUrl,
      endpoint: this.config.get<string>('R2_ENDPOINT')?.trim() || `https://${accountId}.r2.cloudflarestorage.com`,
    };
  }

  private getClient(configuration: ReturnType<R2StorageService['getConfiguration']>) {
    const key = `${configuration.endpoint}:${configuration.accessKeyId}`;
    if (!this.client || this.clientKey !== key) {
      this.client = new S3Client({
        region: 'auto',
        endpoint: configuration.endpoint,
        credentials: {
          accessKeyId: configuration.accessKeyId,
          secretAccessKey: configuration.secretAccessKey,
        },
      });
      this.clientKey = key;
    }
    return this.client;
  }

  private safeFileName(originalname: string) {
    return originalname.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'image';
  }

  private publicUrlForKey(publicUrl: string, key: string) {
    return `${publicUrl}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }

  private async uploadAtPrefix(prefix: string, file: ImageFile) {
    const configuration = this.getConfiguration();
    const key = `${prefix}/${randomUUID()}-${this.safeFileName(file.originalname)}`;
    await this.getClient(configuration).send(new PutObjectCommand({
      Bucket: configuration.bucket,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
      CacheControl: 'public, max-age=31536000, immutable',
    }));
    return { key, url: this.publicUrlForKey(configuration.publicUrl, key) };
  }

  async uploadPropertyImage(propertyId: string, file: ImageFile) {
    return this.uploadAtPrefix(`properties/${propertyId}`, file);
  }

  // Kept as the storage boundary used by the existing property media service.
  async uploadImage(propertyId: string, file: ImageFile) {
    return this.uploadPropertyImage(propertyId, file);
  }

  async uploadAgencyLogo(agencyId: string, file: ImageFile) {
    return this.uploadAtPrefix(`agencies/${agencyId}`, file);
  }

  async uploadAgentPhoto(agentProfileId: string, file: ImageFile) {
    return this.uploadAtPrefix(`agents/${agentProfileId}`, file);
  }

  async uploadArticleImage(file: ImageFile) {
    return this.uploadAtPrefix("articles", file);
  }

  async uploadEstimationImage(requestId: string, file: ImageFile) {
    return this.uploadAtPrefix(`estimations/${requestId}`, file);
  }

  async deleteImageByUrl(url: string) {
    const configuration = this.getConfiguration();
    const base = new URL(`${configuration.publicUrl}/`);
    const parsed = new URL(url);
    const basePath = base.pathname.replace(/\/+$/, '');
    if (parsed.origin !== base.origin || !parsed.pathname.startsWith(`${basePath}/`)) return;

    const key = decodeURIComponent(parsed.pathname.slice(basePath.length + 1));
    if (!key) return;
    await this.getClient(configuration).send(new DeleteObjectCommand({
      Bucket: configuration.bucket,
      Key: key,
    }));
  }

  private getDocumentsBucket() {
    const bucket = this.config.get<string>('R2_DOCUMENTS_BUCKET_NAME')?.trim();
    if (!bucket) {
      throw new ServiceUnavailableException('Private R2 document storage is not configured');
    }
    return bucket;
  }

  async uploadDocument(propertyId: string, file: ImageFile) {
    const configuration = this.getConfiguration();
    const bucket = this.getDocumentsBucket();
    const key = `properties/${propertyId}/documents/${randomUUID()}-${this.safeFileName(file.originalname)}`;
    await this.getClient(configuration).send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: file.buffer,
      ContentType: file.mimetype,
      ContentDisposition: `attachment; filename="${this.safeFileName(file.originalname)}"`,
    }));
    return { key };
  }

  async getDocumentDownloadUrl(key: string, expiresInSeconds = 600) {
    const configuration = this.getConfiguration();
    const bucket = this.getDocumentsBucket();
    return getSignedUrl(
      this.getClient(configuration),
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }

  async deleteDocument(key: string) {
    const configuration = this.getConfiguration();
    const bucket = this.getDocumentsBucket();
    await this.getClient(configuration).send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }
}
