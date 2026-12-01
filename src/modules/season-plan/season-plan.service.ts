import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateSeasonPlanDto,
  SeasonBlockInput,
} from '@/types/season-plan/create-season-plan.dto';
import { UpdateSeasonPlanDto } from '@/types/season-plan/update-season-plan.dto';

const parseDate = (s?: string) =>
  s ? new Date(`${s.slice(0, 10)}T00:00:00.000Z`) : null;

@Injectable()
export class SeasonPlanService {
  constructor(private readonly prisma: PrismaService) {}

  private mapBlock(b: SeasonBlockInput) {
    return {
      kind: b.kind,
      titleUz: b.titleUz ?? null,
      titleRu: b.titleRu ?? null,
      weeks: b.weeks,
      focusUz: b.focusUz ?? null,
      focusRu: b.focusRu ?? null,
      sequenceOrder: b.sequenceOrder,
    };
  }

  private readonly include = {
    ageCategory: { select: { id: true, titleUz: true, titleRu: true } },
    blocks: { orderBy: { sequenceOrder: 'asc' as const } },
  };

  list(userId: number) {
    return this.prisma.seasonPlan.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: this.include,
    });
  }

  async get(userId: number, id: number) {
    const plan = await this.prisma.seasonPlan.findFirst({
      where: { id, userId },
      include: this.include,
    });
    if (!plan) throw new NotFoundException(`Season plan ${id} not found`);
    return plan;
  }

  create(userId: number, dto: CreateSeasonPlanDto) {
    return this.prisma.seasonPlan.create({
      data: {
        userId,
        title: dto.title ?? 'Mavsum rejasi',
        ageCategoryId: dto.ageCategoryId ?? null,
        startDate: parseDate(dto.startDate),
        blocks: { create: (dto.blocks ?? []).map((b) => this.mapBlock(b)) },
      },
      include: this.include,
    });
  }

  async update(userId: number, id: number, dto: UpdateSeasonPlanDto) {
    await this.get(userId, id);
    return this.prisma.$transaction(async (tx) => {
      if (dto.blocks !== undefined) {
        await tx.seasonBlock.deleteMany({ where: { seasonPlanId: id } });
      }
      return tx.seasonPlan.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.ageCategoryId !== undefined
            ? { ageCategoryId: dto.ageCategoryId ?? null }
            : {}),
          ...(dto.startDate !== undefined
            ? { startDate: parseDate(dto.startDate) }
            : {}),
          ...(dto.blocks !== undefined
            ? { blocks: { create: dto.blocks.map((b) => this.mapBlock(b)) } }
            : {}),
        },
        include: this.include,
      });
    });
  }

  async remove(userId: number, id: number) {
    await this.get(userId, id);
    return this.prisma.seasonPlan.delete({ where: { id } });
  }
}
