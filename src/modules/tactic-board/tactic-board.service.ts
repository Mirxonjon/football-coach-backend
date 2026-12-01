import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTacticBoardDto } from '@/types/tactic-board/create-tactic-board.dto';
import { UpdateTacticBoardDto } from '@/types/tactic-board/update-tactic-board.dto';

@Injectable()
export class TacticBoardService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: number) {
    return this.prisma.tacticBoard.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async get(userId: number, id: number) {
    const board = await this.prisma.tacticBoard.findFirst({
      where: { id, userId },
    });
    if (!board) throw new NotFoundException(`Tactic board ${id} not found`);
    return board;
  }

  create(userId: number, dto: CreateTacticBoardDto) {
    return this.prisma.tacticBoard.create({
      data: {
        userId,
        title: dto.title ?? 'Taktik doska',
        data: dto.data as Prisma.InputJsonValue,
      },
    });
  }

  async update(userId: number, id: number, dto: UpdateTacticBoardDto) {
    await this.get(userId, id);
    return this.prisma.tacticBoard.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.data !== undefined
          ? { data: dto.data as Prisma.InputJsonValue }
          : {}),
      },
    });
  }

  async remove(userId: number, id: number) {
    await this.get(userId, id);
    return this.prisma.tacticBoard.delete({ where: { id } });
  }
}
