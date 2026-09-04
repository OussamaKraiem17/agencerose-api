import { Injectable, NotFoundException } from "@nestjs/common";
import { ArticleStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { CreateArticleDto } from "./dto/create-article.dto";
import { UpdateArticleDto } from "./dto/update-article.dto";
import { R2StorageService, type ImageFile } from "../../common/storage/r2-storage.service";

const publicSelect = {
  id: true, slug: true, title: true, excerpt: true, body: true,
  coverImageUrl: true, category: true, publishedAt: true, createdAt: true, updatedAt: true,
  author: { select: { firstName: true, lastName: true } },
} satisfies Prisma.ArticleSelect;

function slugify(value: string) {
  return value.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

@Injectable()
export class ContentService {
  constructor(private readonly prisma: PrismaService, private readonly storage: R2StorageService) {}

  uploadArticleImage(file: ImageFile) {
    return this.storage.uploadArticleImage(file);
  }

  listPublished(category?: string) {
    return this.prisma.article.findMany({
      where: { status: ArticleStatus.PUBLISHED, ...(category ? { category } : {}) },
      orderBy: { publishedAt: "desc" }, select: publicSelect,
    });
  }

  async getPublished(slug: string) {
    const article = await this.prisma.article.findFirst({ where: { slug, status: ArticleStatus.PUBLISHED }, select: publicSelect });
    if (!article) throw new NotFoundException("Article introuvable");
    return article;
  }

  listAdmin(status?: ArticleStatus) {
    return this.prisma.article.findMany({ where: status ? { status } : undefined, orderBy: { updatedAt: "desc" }, include: { author: { select: { firstName: true, lastName: true, email: true } } } });
  }

  async create(authorId: string, dto: CreateArticleDto, publish = false) {
    const base = slugify(dto.title) || `article-${Date.now()}`;
    let slug = base;
    let index = 2;
    while (await this.prisma.article.findUnique({ where: { slug }, select: { id: true } })) slug = `${base}-${index++}`;
    return this.prisma.article.create({ data: { ...dto, slug, authorId, status: publish ? ArticleStatus.PUBLISHED : ArticleStatus.DRAFT, publishedAt: publish ? new Date() : null }, include: { author: { select: { firstName: true, lastName: true } } } });
  }

  async update(id: string, dto: UpdateArticleDto, publish?: boolean) {
    const current = await this.prisma.article.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Article introuvable");
    const status = publish === undefined ? current.status : publish ? ArticleStatus.PUBLISHED : ArticleStatus.DRAFT;
    return this.prisma.article.update({ where: { id }, data: { ...dto, status, publishedAt: status === ArticleStatus.PUBLISHED ? current.publishedAt ?? new Date() : null }, include: { author: { select: { firstName: true, lastName: true } } } });
  }

  async remove(id: string) {
    try { return await this.prisma.article.delete({ where: { id } }); }
    catch { throw new NotFoundException("Article introuvable"); }
  }
}
