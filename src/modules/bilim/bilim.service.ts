import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateBilimPrincipleDto,
  CreateBilimSourceDto,
  CreateBilimStageDto,
  CreateCoachingTipDto,
  UpdateBilimPrincipleDto,
  UpdateBilimSourceDto,
  UpdateBilimStageDto,
  UpdateCoachingTipDto,
} from '@/types/bilim/bilim.dto';

const order = [{ sortOrder: 'asc' as const }, { id: 'asc' as const }];

@Injectable()
export class BilimService {
  constructor(private readonly prisma: PrismaService) {}

  /** Public payload for the Bilim page: everything active, in one call. */
  async getAll() {
    const [tips, stages, principles, sources] = await Promise.all([
      this.prisma.coachingTip.findMany({ where: { isActive: true }, orderBy: order }),
      this.prisma.bilimStage.findMany({ where: { isActive: true }, orderBy: order }),
      this.prisma.bilimPrinciple.findMany({ where: { isActive: true }, orderBy: order }),
      this.prisma.bilimSource.findMany({ orderBy: order }),
    ]);
    return { tips, stages, principles, sources };
  }

  /** Admin listing includes inactive rows. */
  async adminAll() {
    const [tips, stages, principles, sources] = await Promise.all([
      this.prisma.coachingTip.findMany({ orderBy: order }),
      this.prisma.bilimStage.findMany({ orderBy: order }),
      this.prisma.bilimPrinciple.findMany({ orderBy: order }),
      this.prisma.bilimSource.findMany({ orderBy: order }),
    ]);
    return { tips, stages, principles, sources };
  }

  // ── Tips ───────────────────────────────────────────────────────────────
  createTip(dto: CreateCoachingTipDto) {
    const { cues, ...rest } = dto;
    return this.prisma.coachingTip.create({
      data: { ...rest, cues: (cues ?? []) as unknown as Prisma.InputJsonValue },
    });
  }

  async updateTip(id: number, dto: UpdateCoachingTipDto) {
    await this.mustExist(this.prisma.coachingTip, id, 'Tip');
    const { cues, ...rest } = dto;
    return this.prisma.coachingTip.update({
      where: { id },
      data: {
        ...rest,
        ...(cues !== undefined
          ? { cues: cues as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });
  }

  async removeTip(id: number) {
    await this.mustExist(this.prisma.coachingTip, id, 'Tip');
    return this.prisma.coachingTip.delete({ where: { id } });
  }

  // ── Stages ─────────────────────────────────────────────────────────────
  createStage(dto: CreateBilimStageDto) {
    return this.prisma.bilimStage.create({
      data: { ...dto, data: dto.data as Prisma.InputJsonValue },
    });
  }

  async updateStage(id: number, dto: UpdateBilimStageDto) {
    await this.mustExist(this.prisma.bilimStage, id, 'Stage');
    const { data, ...rest } = dto;
    return this.prisma.bilimStage.update({
      where: { id },
      data: {
        ...rest,
        ...(data !== undefined ? { data: data as Prisma.InputJsonValue } : {}),
      },
    });
  }

  async removeStage(id: number) {
    await this.mustExist(this.prisma.bilimStage, id, 'Stage');
    return this.prisma.bilimStage.delete({ where: { id } });
  }

  // ── Principles ─────────────────────────────────────────────────────────
  createPrinciple(dto: CreateBilimPrincipleDto) {
    const { tips, sources, ...rest } = dto;
    return this.prisma.bilimPrinciple.create({
      data: {
        ...rest,
        tips: (tips ?? []) as unknown as Prisma.InputJsonValue,
        sources: (sources ?? []) as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async updatePrinciple(id: number, dto: UpdateBilimPrincipleDto) {
    await this.mustExist(this.prisma.bilimPrinciple, id, 'Principle');
    const { tips, sources, ...rest } = dto;
    return this.prisma.bilimPrinciple.update({
      where: { id },
      data: {
        ...rest,
        ...(tips !== undefined
          ? { tips: tips as unknown as Prisma.InputJsonValue }
          : {}),
        ...(sources !== undefined
          ? { sources: sources as unknown as Prisma.InputJsonValue }
          : {}),
      },
    });
  }

  async removePrinciple(id: number) {
    await this.mustExist(this.prisma.bilimPrinciple, id, 'Principle');
    return this.prisma.bilimPrinciple.delete({ where: { id } });
  }

  // ── Sources ────────────────────────────────────────────────────────────
  createSource(dto: CreateBilimSourceDto) {
    return this.prisma.bilimSource.create({ data: dto });
  }

  async updateSource(id: number, dto: UpdateBilimSourceDto) {
    await this.mustExist(this.prisma.bilimSource, id, 'Source');
    return this.prisma.bilimSource.update({ where: { id }, data: dto });
  }

  async removeSource(id: number) {
    await this.mustExist(this.prisma.bilimSource, id, 'Source');
    return this.prisma.bilimSource.delete({ where: { id } });
  }

  private async mustExist(
    model: { findUnique: (args: { where: { id: number } }) => Promise<unknown> },
    id: number,
    label: string,
  ) {
    const row = await model.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`${label} ${id} not found`);
  }
}
