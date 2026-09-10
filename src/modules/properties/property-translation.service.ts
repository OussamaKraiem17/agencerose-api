import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../prisma/prisma.service";

const LANGUAGES = ["fr", "en"] as const;
type SupportedLanguage = (typeof LANGUAGES)[number];

@Injectable()
export class PropertyTranslationService {
  private readonly logger = new Logger(PropertyTranslationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async translateProperty(
    propertyId: string,
    title: string,
    description?: string | null,
  ) {
    const endpoint = this.config
      .get<string>("LIBRETRANSLATE_URL")
      ?.trim()
      .replace(/\/$/, "");
    if (!title?.trim()) return;

    for (const language of LANGUAGES) {
      try {
        const translatedTitle = await this.translateSafely(
          endpoint,
          title,
          language,
        );
        if (!translatedTitle) continue;
        const translatedDescription = description?.trim()
          ? await this.translateSafely(endpoint, description, language)
          : null;
        await this.prisma.propertyTranslation.upsert({
          where: { propertyId_language: { propertyId, language } },
          create: {
            propertyId,
            language,
            title: translatedTitle,
            description: translatedDescription,
          },
          update: {
            title: translatedTitle,
            description: translatedDescription,
          },
        });
      } catch (error) {
        this.logger.warn(
          `Translation failed for property ${propertyId} (${language}): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  async ensureTranslation(
    propertyId: string,
    title: string,
    description: string | null | undefined,
    language: SupportedLanguage = "fr",
  ) {
    if (language === "fr" || !title?.trim()) return null;

    const existing = await this.prisma.propertyTranslation.findUnique({
      where: { propertyId_language: { propertyId, language } },
    });
    if (existing) return existing;

    const endpoint = this.config
      .get<string>("LIBRETRANSLATE_URL")
      ?.trim()
      .replace(/\/$/, "");
    const translatedTitle = await this.translateSafely(
      endpoint,
      title,
      language,
    );
    if (!translatedTitle) return null;
    const translatedDescription = description?.trim()
      ? await this.translateSafely(endpoint, description, language)
      : null;

    return this.prisma.propertyTranslation.upsert({
      where: { propertyId_language: { propertyId, language } },
      create: {
        propertyId,
        language,
        title: translatedTitle,
        description: translatedDescription,
      },
      update: {
        title: translatedTitle,
        description: translatedDescription,
      },
    });
  }

  private async translateSafely(
    endpoint: string | undefined,
    text: string,
    language: SupportedLanguage,
  ): Promise<string | null> {
    try {
      return endpoint
        ? await this.translate(endpoint, text, language)
        : await this.translateWithMyMemory(text, language);
    } catch (error) {
      this.logger.warn(
        `Translation fallback used (${language}): ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async translate(
    endpoint: string,
    text: string,
    target: SupportedLanguage,
  ) {
    const response = await fetch(`${endpoint}/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        q: text,
        source: "auto",
        target,
        format: "text",
        ...(this.config.get<string>("LIBRETRANSLATE_API_KEY")
          ? { api_key: this.config.get<string>("LIBRETRANSLATE_API_KEY") }
          : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok)
      throw new Error(`LibreTranslate returned ${response.status}`);
    const payload = (await response.json()) as { translatedText?: string };
    if (!payload.translatedText)
      throw new Error("LibreTranslate returned no translated text");
    return payload.translatedText;
  }

  private async translateWithMyMemory(text: string, target: SupportedLanguage) {
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", text);
    url.searchParams.set("langpair", `autodetect|${target}`);
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error(`MyMemory returned ${response.status}`);
    const payload = (await response.json()) as {
      responseStatus?: number;
      responseData?: { translatedText?: string };
    };
    if (
      payload.responseStatus !== 200 ||
      !payload.responseData?.translatedText
    ) {
      throw new Error("MyMemory returned no translated text");
    }
    return payload.responseData.translatedText;
  }
}
