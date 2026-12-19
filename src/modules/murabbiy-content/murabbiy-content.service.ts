import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
    await this.checkRefs(kind, dto.data);
    return this.model(kind).create({ data: { ...dto, data: { ...dto.data, id: dto.key, ages: dto.ages } } });
  }

  async update(kind: ContentKind, id: number, dto: UpdateMurabbiyContentDto) {
    const row = await this.mustExist(kind, id);
    if (dto.key && dto.key !== row.key) {
      if (await this.model(kind).findUnique({ where: { key: dto.key } }))
        throw new ConflictException(`Key "${dto.key}" already exists`);
      await this.notUsedBySeasons(kind, row.key);
    }
    if (dto.data) await this.checkRefs(kind, dto.data);
    const key = dto.key ?? row.key;
    const ages = dto.ages ?? row.ages;
    const data = dto.data ?? (dto.key || dto.ages ? (row.data as Record<string, unknown>) : undefined);
    return this.model(kind).update({
      where: { id },
      data: { ...dto, ...(data ? { data: { ...data, id: key, ages } } : {}) },
    });
  }

  async remove(kind: ContentKind, id: number) {
    const row = await this.mustExist(kind, id);
    await this.notUsedBySeasons(kind, row.key);
    return this.model(kind).delete({ where: { id } });
  }

  /** Every drill key of a plan, every plan key of a season, must exist — a typo would show an empty slot to coaches. */
  private async checkRefs(kind: ContentKind, data: Record<string, unknown>) {
    const bad = kind === 'plan' ? planShapeError(data) : seasonShapeError(data);
    if (bad) throw new BadRequestException(`Invalid ${kind} data: ${bad}`);
    const keys = kind === 'plan' ? planDrillKeys(data) : seasonPlanKeys(data);
    if (!keys.length) return;
    const found =
      kind === 'plan'
        ? (await this.prisma.drill.findMany({ where: { sourceId: { in: keys } }, select: { sourceId: true } })).map((d) => d.sourceId)
        : (await this.prisma.planTemplate.findMany({ where: { key: { in: keys } }, select: { key: true } })).map((p) => p.key);
    const missing = [...new Set(keys.filter((k) => !found.includes(k)))];
    if (missing.length)
      throw new BadRequestException(`${kind === 'plan' ? 'Unknown drill keys' : 'Unknown plan keys'}: ${missing.join(', ')}`);
  }

  /** A ready plan that a season programme points to can be neither renamed nor deleted. */
  private async notUsedBySeasons(kind: ContentKind, key: string) {
    if (kind !== 'plan') return;
    const seasons: { key: string; data: Prisma.JsonValue }[] = await this.prisma.seasonProgram.findMany({ select: { key: true, data: true } });
    const users = seasons.filter((s) => seasonPlanKeys((s.data ?? {}) as Record<string, unknown>).includes(key)).map((s) => s.key);
    if (users.length) throw new ConflictException(`Plan "${key}" is used by season programmes: ${users.join(', ')}`);
  }

  private async mustExist(kind: ContentKind, id: number): Promise<Row> {
    const row = await this.model(kind).findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`${kind} ${id} not found`);
    return row;
  }
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** Drill keys in a plan's phases. */
export function planDrillKeys(data: Record<string, unknown>): string[] {
  const ph = (data.phases ?? {}) as Record<string, unknown>;
  return ['warm', 'main', 'cool'].flatMap((p) => strs(ph[p]));
}

/** Plan keys a season programme's units point to. */
export function seasonPlanKeys(data: Record<string, unknown>): string[] {
  return (Array.isArray(data.units) ? data.units : []).flatMap((u) => strs((u as Record<string, unknown>)?.tpl));
}

const isText = (v: unknown) => {
  const t = v as Record<string, unknown> | null;
  return !!t && typeof t === 'object' && typeof t.uz === 'string' && typeof t.ru === 'string';
};
const isStrList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const UNIT_KINDS = ['prep', 'comp', 'trans', 'block', 'week', 'break'];

/** The user site renders these objects as they are: a wrong shape would break the page for every coach. */
export function planShapeError(d: Record<string, unknown>): string | null {
  if (!isText(d.title)) return 'title must be {uz, ru}';
  if (d.focus !== undefined && !isText(d.focus)) return 'focus must be {uz, ru}';
  const ph = d.phases as Record<string, unknown> | undefined;
  if (!ph || typeof ph !== 'object' || !['warm', 'main', 'cool'].every((k) => isStrList(ph[k])))
    return 'phases must be {warm, main, cool} lists of drill keys';
  if (!planDrillKeys(d).length) return 'a plan needs at least one drill';
  return null;
}

export function seasonShapeError(d: Record<string, unknown>): string | null {
  if (!isText(d.title)) return 'title must be {uz, ru}';
  if (d.summary !== undefined && !isText(d.summary)) return 'summary must be {uz, ru}';
  if (!Number.isInteger(d.startMonth) || (d.startMonth as number) < 0 || (d.startMonth as number) > 11)
    return 'startMonth must be 0–11';
  if (d.rules !== undefined && !(Array.isArray(d.rules) && d.rules.every(isText))) return 'rules must be a list of {uz, ru}';
  if (!Array.isArray(d.units) || !d.units.length) return 'units must be a non-empty list';
  for (const u of d.units as Record<string, unknown>[]) {
    if (!u || typeof u.id !== 'string' || !u.id) return 'every unit needs an id';
    if (!UNIT_KINDS.includes(u.kind as string)) return `unit ${u.id}: kind must be one of ${UNIT_KINDS.join(', ')}`;
    if (!isText(u.title)) return `unit ${u.id}: title must be {uz, ru}`;
    if (u.focus !== undefined && !isText(u.focus)) return `unit ${u.id}: focus must be {uz, ru}`;
    if (!Number.isInteger(u.weeks) || (u.weeks as number) < 0 || (u.weeks as number) > 52) return `unit ${u.id}: weeks must be 0–52`;
    if (u.tpl !== undefined && !isStrList(u.tpl)) return `unit ${u.id}: tpl must be a list of plan keys`;
  }
  if (new Set((d.units as { id: string }[]).map((u) => u.id)).size !== d.units.length) return 'unit ids must be unique';
  return null;
}
