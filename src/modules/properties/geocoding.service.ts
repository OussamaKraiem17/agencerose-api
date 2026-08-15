import { Injectable } from '@nestjs/common';

export type GeocodeInput = {
  avenue?: string | null;
  landmark?: string | null;
  neighborhood?: string | null;
  commune?: string | null;
  city?: string | null;
  province?: string | null;
};

@Injectable()
export class GeocodingService {
  private normalize(value?: string | null) {
    if (typeof value !== 'string') {
      return '';
    }

    return value.trim();
  }

  async geocode(input: GeocodeInput): Promise<{ latitude: number; longitude: number; precision: string } | null> {
    const queryParts = [
      this.normalize(input.avenue),
      this.normalize(input.landmark),
      this.normalize(input.neighborhood),
      this.normalize(input.commune),
      this.normalize(input.city),
      this.normalize(input.province),
    ].filter(Boolean);

    if (queryParts.length === 0) {
      return null;
    }

    const query = `${queryParts.join(', ')}, République Démocratique du Congo`;
    const accessToken = process.env.MAPBOX_ACCESS_TOKEN;

    if (!accessToken) {
      throw new Error('Mapbox access token is not configured');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    try {
      const response = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${encodeURIComponent(accessToken)}&limit=1`,
        { signal: controller.signal },
      );

      if (response.status === 401) {
        throw new Error('Mapbox authentication failed (401)');
      }

      if (response.status >= 500) {
        throw new Error(`Mapbox geocoding service error (${response.status})`);
      }

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as {
        features?: Array<{
          center?: [number, number];
          place_type?: string[];
        }>;
      };

      const feature = payload.features?.[0];
      if (!feature?.center || feature.center.length < 2) {
        return null;
      }

      const [longitude, latitude] = feature.center;
      return {
        latitude,
        longitude,
        precision: feature.place_type?.[0] ?? 'point',
      };
    } catch (error: any) {
      if (error?.name === 'AbortError') {
        throw new Error('Mapbox geocoding request timed out');
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
