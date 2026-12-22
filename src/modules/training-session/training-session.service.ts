import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, SessionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateTrainingSessionDto,
  SessionItemInput,
} from '@/types/training-session/create-training-session.dto';
import { UpdateTrainingSessionDto } from '@/types/training-session/update-training-session.dto';

const parseDate = (s?: string) =>
  s ? new Date(`${s.slice(0, 10)}T00:00:00.000Z`) : null;

export type SessionListFilter = {
  status?: SessionStatus;
  from?: string;
  to?: string;
};

// Lightweight drill info embedded in a session's items. The full animation is
// fetched on demand via GET /drills/:id (which applies the paywall) when the
// coach runs the session, so it is intentionally omitted here.
const drillPreviewSelect = {
  id: true,
  titleUz: true,
  titleRu: true,
  mediaType: true,
  thumbnailUrl: true,
  isFree: true,
} as const;

const teamSelect = { select: { id: true, name: true, deletedAt: true } };
/** A session of a deleted team stays, without its team (as when teams were erased). */
function hideDeletedTeam<T extends { teamId: number | null; team: { id: number; name: string; deletedAt: Date | null } | null }>(s: T) {
  const { team, ...rest } = s;
  if (!team || team.deletedAt) return { ...rest, teamId: null, team: null };
  return { ...rest, team: { id: team.id, name: team.name } };
}

@Injectable()
export class TrainingSessionService {
  constructor(private readonly prisma: PrismaService) {}

  /** Linking a session to a group is only allowed for the coach's own teams. */
  private async assertTeam(userId: number, teamId: number) {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, userId, deletedAt: null },
    });
    if (!team) throw new NotFoundException(`Team ${teamId} not found`);
  }

  private mapItem(it: SessionItemInput) {
    return {
      phase: it.phase,
      drillId: it.drillId ?? null,
      titleUz: it.titleUz ?? null,
      titleRu: it.titleRu ?? null,
      durationMin: it.durationMin ?? null,
      notesUz: it.notesUz ?? null,
      notesRu: it.notesRu ?? null,
      sequenceOrder: it.sequenceOrder,
    };
  }

  async list(userId: number, filter: SessionListFilter = {}) {
    const where: Prisma.TrainingSessionWhereInput = { userId };
    if (filter.status) where.status = filter.status;
    if (filter.from || filter.to) {
      where.scheduledDate = {};
      if (filter.from) where.scheduledDate.gte = parseDate(filter.from)!;
      if (filter.to) where.scheduledDate.lte = parseDate(filter.to)!;
    }
    const rows = await this.prisma.trainingSession.findMany({
      where,
      orderBy: [{ scheduledDate: 'asc' }, { updatedAt: 'desc' }],
      include: {
        ageCategory: { select: { id: true, titleUz: true, titleRu: true } },
        team: teamSelect,
        // durations only — the PF-style list shows each session's total minutes
        items: { select: { durationMin: true } },
        _count: { select: { items: true } },
      },
    });
    return rows.map(hideDeletedTeam);
  }

  async get(userId: number, id: number) {
    const session = await this.prisma.trainingSession.findFirst({
      where: { id, userId },
      include: {
        ageCategory: { select: { id: true, titleUz: true, titleRu: true } },
        team: teamSelect,
        items: {
          orderBy: { sequenceOrder: 'asc' },
          include: { drill: { select: drillPreviewSelect } },
        },
      },
    });
    if (!session) throw new NotFoundException(`Training session ${id} not found`);
    return hideDeletedTeam(session);
  }

  async create(userId: number, dto: CreateTrainingSessionDto) {
    if (dto.teamId != null) await this.assertTeam(userId, dto.teamId);
    const created = await this.prisma.trainingSession.create({
      data: {
        userId,
        title: dto.title ?? "Mashg'ulot",
        ageCategoryId: dto.ageCategoryId ?? null,
        teamId: dto.teamId ?? null,
        scheduledDate: parseDate(dto.scheduledDate),
        scheduledTime: dto.scheduledTime ?? null,
        notes: dto.notes ?? null,
        tasks: dto.tasks ?? null,
        place: dto.place ?? null,
        equipment: dto.equipment ?? null,
        status: dto.status ?? SessionStatus.DRAFT,
        items: { create: (dto.items ?? []).map((it) => this.mapItem(it)) },
      },
      include: {
        team: teamSelect,
        items: {
          orderBy: { sequenceOrder: 'asc' },
          include: { drill: { select: drillPreviewSelect } },
        },
      },
    });
    return hideDeletedTeam(created);
  }

  async update(userId: number, id: number, dto: UpdateTrainingSessionDto) {
    await this.get(userId, id);
    if (dto.teamId != null) await this.assertTeam(userId, dto.teamId);
    // Items are replaced wholesale — simplest correct model for a builder that
    // sends the full ordered list on every save.
    const updated = await this.prisma.$transaction(async (tx) => {
      if (dto.items !== undefined) {
        await tx.trainingSessionItem.deleteMany({ where: { sessionId: id } });
      }
      return tx.trainingSession.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.ageCategoryId !== undefined
            ? { ageCategoryId: dto.ageCategoryId ?? null }
            : {}),
          ...(dto.teamId !== undefined ? { teamId: dto.teamId ?? null } : {}),
          ...(dto.scheduledDate !== undefined
            ? { scheduledDate: parseDate(dto.scheduledDate) }
            : {}),
          ...(dto.scheduledTime !== undefined
            ? { scheduledTime: dto.scheduledTime ?? null }
            : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes ?? null } : {}),
          ...(dto.tasks !== undefined ? { tasks: dto.tasks ?? null } : {}),
          ...(dto.place !== undefined ? { place: dto.place ?? null } : {}),
          ...(dto.equipment !== undefined
            ? { equipment: dto.equipment ?? null }
            : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.items !== undefined
            ? { items: { create: dto.items.map((it) => this.mapItem(it)) } }
            : {}),
        },
        include: {
          team: teamSelect,
          items: {
            orderBy: { sequenceOrder: 'asc' },
            include: { drill: { select: drillPreviewSelect } },
          },
        },
      });
    });
    return hideDeletedTeam(updated);
  }

  async remove(userId: number, id: number) {
    await this.get(userId, id);
    return this.prisma.trainingSession.delete({ where: { id } });
  }
}
