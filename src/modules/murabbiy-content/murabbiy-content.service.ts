import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../access/access.service';
import {
  CreateMurabbiyContentDto,
  UpdateMurabbiyContentDto,
} from '@/types/murabbiy-content/murabbiy-content.dto';

export type ContentKind = 'plan' | 'season';

/** What a coach without access sees of a locked item: enough for the card, not the content. */
const CARD_FIELDS: Record<ContentKind, string[]> = {
  plan: ['id', 'ages', 'group', 'title', 'focus', 'source'],
  season: ['id', 'ages', 'source', 'title', 'summary', 'perWeek', 'minutes'],
};

type Row = { id: number; key: string; ages: string; data: Prisma.JsonValue; isFree: boolean; isActive: boolean; sortOrder: number };

/**
 * PF ready plans (Tayyor rejalar) and season programmes. Both are "a PF object in `data`"
 * plus the paywall flag, so one service serves both tables.
 */
@Injectable()
export class MurabbiyContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  private model(kind: ContentKind): any {
    return kind === 'plan' ? this.prisma.planTemplate : this.prisma.seasonProgram;
  }

  /** Public list. Locked items keep only their card fields. */
  async list(kind: ContentKind, userId?: number) {
    const paid = userId ? await this.access.hasPaidAccess(userId) : false;
    const rows: Row[] = await this.model(kind).findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => {
      const isLocked = !paid && !r.isFree;
      const data = (r.data ?? {}) as Record<string, unknown>;
      const view = isLocked
        ? Object.fromEntries(CARD_FIELDS[kind].filter((k) => k in data).map((k) => [k, data[k]]))
        : data;
      const out: Record<string, unknown> = { ...view, id: r.key };
      return { id: r.id, key: r.key, ages: r.ages, isFree: r.isFree, isLocked, data: out };
    });
  }

  adminList(kind: ContentKind) {
    return this.model(kind).findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] });
  }

  async create(kind: ContentKind, dto: CreateMurabbiyContentDto) {
    if (await this.model(kind).findUnique({ where: { key: dto.key } }))
      throw new ConflictException(`Key "${dto.key}" already exists`);
    return this.model(kind).create({ data: { ...dto, data: { ...dto.data, id: dto.key } } });
  }

  async update(kind: ContentKind, id: number, dto: UpdateMurabbiyContentDto) {
    const row = await this.mustExist(kind, id);
    if (dto.key && dto.key !== row.key && (await this.model(kind).findUnique({ where: { key: dto.key } })))
      throw new ConflictException(`Key "${dto.key}" already exists`);
    const key = dto.key ?? row.key;
    return this.model(kind).update({
      where: { id },
      data: { ...dto, ...(dto.data ? { data: { ...dto.data, id: key } } : {}) },
    });
  }

  async remove(kind: ContentKind, id: number) {
    await this.mustExist(kind, id);
    return this.model(kind).delete({ where: { id } });
  }

  private async mustExist(kind: ContentKind, id: number): Promise<Row> {
    const row = await this.model(kind).findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`${kind} ${id} not found`);
    return row;
  }
}
