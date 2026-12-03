import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { StorageService } from '@/common/services/storage/storage.service';
import { CreateDrillDto } from '@/types/drill/create-drill.dto';
import { UpdateDrillDto } from '@/types/drill/update-drill.dto';
import {
  DrillSortBy,
  DrillSortOrder,
  FilterDrillDto,
} from '@/types/drill/filter-drill.dto';

// Signed media URL lifetime — long enough to watch a clip, short enough that a
// leaked link expires quickly. Mirrors the lesson media TTL.
const MEDIA_URL_TTL_SEC = 60 * 60 * 2; // 2 hours

@Injectable()
export class DrillService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly access: AccessService,
  ) {}

  /** Replace a public R2 URL with a short-lived signed one; pass through external URLs. */
  private async signIfOurR2(
    url: string | null | undefined,
  ): Promise<string | null | undefined> {
    if (!url) return url;
    const key = this.storage.urlToKey(url);
    if (!key) return url;
    try {
      return await this.storage.getSignedDownloadUrl(key, MEDIA_URL_TTL_SEC);
    } catch {
      return url;
    }
  }

  // ── Public catalogue ───────────────────────────────────────────────────
  async findAll(userId: number, filter: FilterDrillDto = {}) {
    const paid = await this.access.hasPaidAccess(userId);

    const where: Prisma.DrillWhereInput = {};
    if (filter.ageCategoryId) {
      where.ageCategories = { some: { id: filter.ageCategoryId } };
    }
    if (filter.trainingCategoryId) {
      where.trainingCategoryId = filter.trainingCategoryId;
    }
    if (filter.mediaType) where.mediaType = filter.mediaType;
    if (filter.search) {
      const q = filter.search.trim();
      where.OR = [
        { titleUz: { contains: q, mode: 'insensitive' } },
        { titleRu: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (filter.isFree === true) where.isFree = true;
    else if (filter.isFree === false) where.isFree = false;

    // unlocked=true: paid users see everything; free users see only free drills.
    if (filter.unlocked === true && !paid) where.isFree = true;

    // favorited=true: only this user's favorites.
    if (filter.favorited === true) {
      where.favorites = { some: { userId } };
    }

    const sortField =
      filter.sortBy === DrillSortBy.createdAt
        ? 'createdAt'
        : filter.sortBy === DrillSortBy.id
          ? 'id'
          : 'sortOrder';
    const sortDir = filter.sortOrder === DrillSortOrder.desc ? 'desc' : 'asc';
    const orderBy: Prisma.DrillOrderByWithRelationInput =
      sortField === 'sortOrder'
        ? { sortOrder: sortDir }
        : { [sortField]: sortDir };

    // List rows are lightweight: scalar metadata + age categories + a thumbnail,
    // but NOT the full `animation` payload (that is served on the detail route).
    const select = {
      id: true,
      titleUz: true,
      titleRu: true,
      descriptionUz: true,
      descriptionRu: true,
      developsUz: true,
      developsRu: true,
      doseUz: true,
      doseRu: true,
      mediaType: true,
      videoUrl: true,
      thumbnailUrl: true,
      durationMin: true,
      players: true,
      category: true,
      ageLabel: true,
      equipmentUz: true,
      equipmentRu: true,
      isFree: true,
      sortOrder: true,
      trainingCategoryId: true,
      createdAt: true,
      updatedAt: true,
      ageCategories: {
        select: {
          id: true,
          titleUz: true,
          titleRu: true,
          minAge: true,
          maxAge: true,
        },
      },
      favorites: { where: { userId }, select: { id: true } },
    } satisfies Prisma.DrillSelect;

    const annotate = (d: Prisma.DrillGetPayload<{ select: typeof select }>) => {
      const isLocked = !paid && !d.isFree;
      const { favorites, ...rest } = d;
      return {
        ...rest,
        isLocked,
        isFavorite: favorites.length > 0,
        // Don't leak a usable video URL for locked drills in the list.
        videoUrl: isLocked ? null : rest.videoUrl,
      };
    };

    if (filter.all) {
      const drills = await this.prisma.drill.findMany({
        where,
        select,
        orderBy,
      });
      return { data: drills.map(annotate) };
    }

    const page = Math.max(1, filter.page ?? 1);
    const limit = Math.min(100, Math.max(1, filter.limit ?? 12));
    const skip = (page - 1) * limit;

    const [drills, total] = await this.prisma.$transaction([
      this.prisma.drill.findMany({ where, select, orderBy, skip, take: limit }),
      this.prisma.drill.count({ where }),
    ]);

    return {
      data: drills.map(annotate),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  // ── Single drill (full animation) ──────────────────────────────────────
  async findOne(userId: number, id: number) {
    const drill = await this.prisma.drill.findUnique({
      where: { id },
      include: {
        ageCategories: {
          select: {
            id: true,
            titleUz: true,
            titleRu: true,
            minAge: true,
            maxAge: true,
          },
        },
        favorites: { where: { userId }, select: { id: true } },
      },
    });
    if (!drill) throw new NotFoundException(`Drill ${id} not found`);

    const paid = await this.access.hasPaidAccess(userId);
    const unlocked = paid || drill.isFree;
    const { favorites, ...rest } = drill;

    if (!unlocked) {
      // Locked: list metadata but strip the payload (animation + media).
      return {
        ...rest,
        animation: null,
        videoUrl: null,
        isLocked: true,
        isFavorite: favorites.length > 0,
      };
    }

    const [videoUrl, thumbnailUrl] = await Promise.all([
      this.signIfOurR2(rest.videoUrl),
      this.signIfOurR2(rest.thumbnailUrl),
    ]);

    return {
      ...rest,
      videoUrl,
      thumbnailUrl,
      isLocked: false,
      isFavorite: favorites.length > 0,
    };
  }

  // ── Favorites ──────────────────────────────────────────────────────────
  async listFavorites(userId: number, filter: FilterDrillDto = {}) {
    return this.findAll(userId, { ...filter, favorited: true });
  }

  async addFavorite(userId: number, drillId: number) {
    await this.findDrillOrFail(drillId);
    await this.prisma.drillFavorite.upsert({
      where: { userId_drillId: { userId, drillId } },
      create: { userId, drillId },
      update: {},
    });
    return { drillId, isFavorite: true };
  }

  async removeFavorite(userId: number, drillId: number) {
    await this.prisma.drillFavorite
      .delete({ where: { userId_drillId: { userId, drillId } } })
      .catch(() => undefined); // idempotent — removing a non-favorite is a no-op
    return { drillId, isFavorite: false };
  }

  // ── Admin CRUD ─────────────────────────────────────────────────────────
  async create(dto: CreateDrillDto) {
    const { ageCategoryIds, animation, ...rest } = dto;
    return this.prisma.drill.create({
      data: {
        ...rest,
        animation: (animation ?? undefined) as Prisma.InputJsonValue | undefined,
        ageCategories: ageCategoryIds?.length
          ? { connect: ageCategoryIds.map((id) => ({ id })) }
          : undefined,
      },
      include: { ageCategories: { select: { id: true } } },
    });
  }

  async update(id: number, dto: UpdateDrillDto) {
    await this.findDrillOrFail(id);
    const { ageCategoryIds, animation, ...rest } = dto;
    return this.prisma.drill.update({
      where: { id },
      data: {
        ...rest,
        ...(animation !== undefined
          ? { animation: animation as Prisma.InputJsonValue }
          : {}),
        ...(ageCategoryIds !== undefined
          ? { ageCategories: { set: ageCategoryIds.map((cid) => ({ id: cid })) } }
          : {}),
      },
      include: { ageCategories: { select: { id: true } } },
    });
  }

  async remove(id: number) {
    await this.findDrillOrFail(id);
    return this.prisma.drill.delete({ where: { id } });
  }

  private async findDrillOrFail(id: number) {
    const drill = await this.prisma.drill.findUnique({ where: { id } });
    if (!drill) throw new NotFoundException(`Drill ${id} not found`);
    return drill;
  }
}
