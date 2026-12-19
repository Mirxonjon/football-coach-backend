import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import { StorageService } from '@/common/services/storage/storage.service';
import { CreateDrillDto } from '@/types/drill/create-drill.dto';
import { UpdateDrillDto } from '@/types/drill/update-drill.dto';
import {
  AdminFilterDrillDto,
  DrillSortBy,
  DrillSortOrder,
  FilterDrillDto,
} from '@/types/drill/filter-drill.dto';

// Signed media URL lifetime — long enough to watch a clip, short enough that a
// leaked link expires quickly. Mirrors the lesson media TTL.
const MEDIA_URL_TTL_SEC = 60 * 60 * 2; // 2 hours

/** No user can have this id — keeps per-user relation filters empty for anonymous calls. */
const NO_USER = -1;

/** PF premium/split.ts `teaser`: what a coach without access may read of the description. */
const TEASER = 110;
export function teaser(s: string | null | undefined): string | null {
  if (!s) return s ?? null;
  if (s.length <= TEASER) return s;
  const short = s.slice(0, TEASER);
  return (
    short.slice(0, Math.max(short.lastIndexOf(' '), 60)).replace(/[\s,.;:–-]+$/, '') + '…'
  );
}

/** PF locks a drill to its catalog card: name, meta and a teaser. Everything else goes. */
function lockedView<T extends Record<string, any>>(d: T): T {
  return {
    ...d,
    descriptionUz: teaser(d.descriptionUz),
    descriptionRu: teaser(d.descriptionRu),
    developsUz: null,
    developsRu: null,
    tipsUz: null,
    tipsRu: null,
    doseUz: null,
    doseRu: null,
    points: null,
    benefit: null,
    videoUrl: null,
    ...('animation' in d ? { animation: null } : {}),
  };
}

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
  /** userId is undefined for anonymous visitors (the catalogue is public, PF-style). */
  async findAll(userId: number | undefined, filter: FilterDrillDto = {}) {
    const paid = userId ? await this.access.hasPaidAccess(userId) : false;
    const uid = userId ?? NO_USER;

    const where: Prisma.DrillWhereInput = { isActive: true };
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
      where.favorites = { some: { userId: uid } };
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
    const baseSelect = {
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
      sourceId: true,
      diagram: true,
      bookKey: true,
      points: true,
      benefit: true,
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
      favorites: { where: { userId: uid }, select: { id: true } },
    } satisfies Prisma.DrillSelect;
    // One heavy column, only when asked for (the PF catalogue draws every open drill).
    const select = filter.withAnimation ? { ...baseSelect, animation: true } : baseSelect;

    const annotate = (d: Prisma.DrillGetPayload<{ select: typeof baseSelect }> & { animation?: Prisma.JsonValue }) => {
      const isLocked = !paid && !d.isFree;
      const { favorites, ...rest } = d;
      return {
        ...(isLocked ? lockedView(rest) : rest),
        isLocked,
        isFavorite: favorites.length > 0,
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
  async findOne(userId: number | undefined, id: number) {
    const uid = userId ?? NO_USER;
    const drill = await this.prisma.drill.findFirst({
      where: { id, isActive: true },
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
        favorites: { where: { userId: uid }, select: { id: true } },
      },
    });
    if (!drill) throw new NotFoundException(`Drill ${id} not found`);

    const paid = userId ? await this.access.hasPaidAccess(userId) : false;
    const unlocked = paid || drill.isFree;
    const { favorites, ...rest } = drill;

    if (!unlocked) {
      // Locked: list metadata but strip the payload (animation + media).
      return {
        ...lockedView(rest),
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
  /** Admin listing: every drill, hidden ones too, with the full payload (no paywall). */
  /** Admin list: hidden drills too, full payload, searchable by title or PF key, paginated unless all=true. */
  async adminList(filter: AdminFilterDrillDto = {}) {
    const where: Prisma.DrillWhereInput = {};
    if (filter.isActive !== undefined) where.isActive = filter.isActive;
    if (filter.isFree !== undefined) where.isFree = filter.isFree;
    if (filter.mediaType) where.mediaType = filter.mediaType;
    if (filter.ageCategoryId) where.ageCategories = { some: { id: filter.ageCategoryId } };
    if (filter.search?.trim()) {
      const q = filter.search.trim();
      where.OR = [
        { titleUz: { contains: q, mode: 'insensitive' } },
        { titleRu: { contains: q, mode: 'insensitive' } },
        { sourceId: { contains: q, mode: 'insensitive' } },
      ];
    }
    const dir = filter.sortOrder === DrillSortOrder.desc ? 'desc' : 'asc';
    const orderBy: Prisma.DrillOrderByWithRelationInput[] =
      filter.sortBy === DrillSortBy.createdAt ? [{ createdAt: dir }]
        : filter.sortBy === DrillSortBy.id ? [{ id: dir }]
          : [{ sortOrder: dir }, { id: 'asc' }];
    const include = { ageCategories: { select: { id: true, titleUz: true, titleRu: true } } };
    if (filter.all) return { data: await this.prisma.drill.findMany({ where, orderBy, include }) };

    const page = Math.max(1, filter.page ?? 1);
    const limit = Math.min(100, Math.max(1, filter.limit ?? 20));
    const [data, total] = await this.prisma.$transaction([
      this.prisma.drill.findMany({ where, orderBy, include, skip: (page - 1) * limit, take: limit }),
      this.prisma.drill.count({ where }),
    ]);
    return { data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
  }

  /** Admin editor: one drill whatever its state (hidden ones included). */
  async adminOne(id: number) {
    const drill = await this.prisma.drill.findUnique({
      where: { id },
      include: { ageCategories: { select: { id: true, titleUz: true, titleRu: true } } },
    });
    if (!drill) throw new NotFoundException('Drill not found');
    return drill;
  }

  async create(dto: CreateDrillDto) {
    const { ageCategoryIds, animation, points, benefit, ...rest } = dto;
    const drill = await this.prisma.drill.create({
      data: {
        ...rest,
        animation: (animation ?? undefined) as Prisma.InputJsonValue | undefined,
        points: (points ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
        benefit: (benefit ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
        ageCategories: ageCategoryIds?.length
          ? { connect: ageCategoryIds.map((id) => ({ id })) }
          : undefined,
      },
      include: { ageCategories: { select: { id: true } } },
    });
    if (drill.sourceId) return drill;
    // Ready plans reference drills by sourceId, so a drill made in Coach Hub gets one too.
    return this.prisma.drill.update({
      where: { id: drill.id },
      data: { sourceId: `ch-${drill.id}` },
      include: { ageCategories: { select: { id: true } } },
    });
  }

  async update(id: number, dto: UpdateDrillDto) {
    await this.findDrillOrFail(id);
    const { ageCategoryIds, animation, points, benefit, ...rest } = dto;
    const json = (v: unknown) =>
      v === null ? Prisma.DbNull : (v as Prisma.InputJsonValue);
    return this.prisma.drill.update({
      where: { id },
      data: {
        ...rest,
        ...(animation !== undefined ? { animation: json(animation) } : {}),
        ...(points !== undefined ? { points: json(points) } : {}),
        ...(benefit !== undefined ? { benefit: json(benefit) } : {}),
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
