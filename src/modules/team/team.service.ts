import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTeamDto } from '@/types/team/create-team.dto';
import { UpdateTeamDto } from '@/types/team/update-team.dto';
import {
  CreatePlayerDto,
  UpdatePlayerDto,
  UpsertPlayerEvalDto,
} from '@/types/team/player.dto';
import { Prisma } from '@prisma/client';
import { SetAttendanceDto } from '@/types/team/set-attendance.dto';
import { open, seal } from '@/common/helpers/sealed';

const parseDate = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

const playerOrder = [{ number: 'asc' as const }, { name: 'asc' as const }];
const live = { deletedAt: null };
const readable = <T extends { medical: string | null }>(p: T): T => ({ ...p, medical: open(p.medical) });

/** "Deletes" players: they disappear for the coach, their history stays. The parents' access ends at once. */
export async function hidePlayers(tx: Prisma.TransactionClient, ids: number[]) {
  const where = { playerId: { in: ids } };
  await tx.parentLink.deleteMany({ where });
  await tx.parentInvite.deleteMany({ where });
  await tx.player.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
}

@Injectable()
export class TeamService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Teams ──────────────────────────────────────────────────────────────
  listTeams(userId: number) {
    return this.prisma.team.findMany({
      where: { userId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      include: {
        ageCategory: { select: { id: true, titleUz: true, titleRu: true } },
        _count: { select: { players: { where: live } } },
      },
    });
  }

  async getTeam(userId: number, id: number) {
    const team = await this.prisma.team.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        ageCategory: { select: { id: true, titleUz: true, titleRu: true } },
        players: { where: live, orderBy: playerOrder },
      },
    });
    if (!team) throw new NotFoundException(`Team ${id} not found`);
    return { ...team, players: team.players.map(readable) };
  }

  private async assertTeam(userId: number, teamId: number) {
    const team = await this.prisma.team.findFirst({ where: { id: teamId, userId, deletedAt: null } });
    if (!team) throw new NotFoundException(`Team ${teamId} not found`);
    return team;
  }

  createTeam(userId: number, dto: CreateTeamDto) {
    return this.prisma.team.create({
      data: {
        userId,
        name: dto.name,
        ageCategoryId: dto.ageCategoryId ?? null,
        players: dto.players?.length
          ? {
              create: dto.players.map((p) => ({
                name: p.name,
                number: p.number ?? null,
              })),
            }
          : undefined,
      },
      include: { players: { orderBy: playerOrder } },
    });
  }

  async updateTeam(userId: number, id: number, dto: UpdateTeamDto) {
    await this.assertTeam(userId, id);
    const team = await this.prisma.team.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.ageCategoryId !== undefined
          ? { ageCategoryId: dto.ageCategoryId ?? null }
          : {}),
      },
      include: { players: { where: live, orderBy: playerOrder } },
    });
    return { ...team, players: team.players.map(readable) };
  }

  /** Hides the team and its players; their attendance and assessments stay in the database. */
  async removeTeam(userId: number, id: number) {
    await this.assertTeam(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const players = await tx.player.findMany({ where: { teamId: id, deletedAt: null }, select: { id: true } });
      await hidePlayers(tx, players.map((p) => p.id));
      return tx.team.update({ where: { id }, data: { deletedAt: new Date() } });
    });
  }

  // ── Players ────────────────────────────────────────────────────────────
  /** Development-profile fields shared by create and update. */
  private playerProfileData(dto: UpdatePlayerDto) {
    return {
      ...(dto.position !== undefined ? { position: dto.position ?? null } : {}),
      ...(dto.birthDate !== undefined
        ? { birthDate: dto.birthDate ? parseDate(dto.birthDate) : null }
        : {}),
      ...(dto.foot !== undefined ? { foot: dto.foot ?? null } : {}),
      ...(dto.parentName !== undefined
        ? { parentName: dto.parentName ?? null }
        : {}),
      ...(dto.parentPhone !== undefined
        ? { parentPhone: dto.parentPhone ?? null }
        : {}),
      ...(dto.medical !== undefined ? { medical: seal(dto.medical ?? null) } : {}),
      ...(dto.note !== undefined ? { note: dto.note ?? null } : {}),
      ...(dto.goals !== undefined
        ? { goals: (dto.goals ?? []) as unknown as Prisma.InputJsonValue }
        : {}),
      ...(dto.photo !== undefined ? { photo: dto.photo ?? null } : {}),
      ...(dto.born !== undefined ? { born: dto.born ?? null } : {}),
      ...(dto.school !== undefined ? { school: dto.school ?? null } : {}),
      ...(dto.phone !== undefined ? { phone: dto.phone ?? null } : {}),
      ...(dto.position2 !== undefined
        ? { position2: dto.position2 ?? null }
        : {}),
      ...(dto.joined !== undefined
        ? { joined: dto.joined ? parseDate(dto.joined) : null }
        : {}),
      ...(dto.emergency !== undefined
        ? { emergency: dto.emergency ?? null }
        : {}),
    };
  }

  async addPlayer(userId: number, teamId: number, dto: CreatePlayerDto) {
    await this.assertTeam(userId, teamId);
    const player = await this.prisma.player.create({
      data: {
        teamId,
        name: dto.name,
        number: dto.number ?? null,
        ...this.playerProfileData(dto),
      },
    });
    return readable(player);
  }

  private async assertPlayer(userId: number, playerId: number) {
    const player = await this.prisma.player.findFirst({
      where: { id: playerId, deletedAt: null, team: { userId, deletedAt: null } },
    });
    if (!player) throw new NotFoundException(`Player ${playerId} not found`);
    return readable(player);
  }

  async updatePlayer(userId: number, playerId: number, dto: UpdatePlayerDto) {
    await this.assertPlayer(userId, playerId);
    // Moving to another team is allowed only within the coach's own teams
    if (dto.teamId !== undefined) await this.assertTeam(userId, dto.teamId);
    const player = await this.prisma.player.update({
      where: { id: playerId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.number !== undefined ? { number: dto.number ?? null } : {}),
        ...(dto.teamId !== undefined ? { teamId: dto.teamId } : {}),
        ...this.playerProfileData(dto),
      },
    });
    return readable(player);
  }

  /** Attendance summary for one player's card: how many sessions marked, how many attended. */
  async playerAttendanceSummary(userId: number, playerId: number) {
    await this.assertPlayer(userId, playerId);
    const [total, present] = await Promise.all([
      this.prisma.attendance.count({ where: { playerId } }),
      this.prisma.attendance.count({ where: { playerId, present: true } }),
    ]);
    return { total, present };
  }

  // ── Development evals (PF Rivojlanish) ─────────────────────────────────
  /** All assessments of one player, oldest first. */
  async listPlayerEvals(userId: number, playerId: number) {
    await this.assertPlayer(userId, playerId);
    return this.prisma.playerEval.findMany({
      where: { playerId },
      orderBy: { date: 'asc' },
    });
  }

  /** Every assessment of the team's players — the Rivojlanish table and
   *  growth charts are computed on the client from this one call. */
  async listTeamEvals(userId: number, teamId: number) {
    await this.assertTeam(userId, teamId);
    return this.prisma.playerEval.findMany({
      where: { player: { teamId, deletedAt: null } },
      orderBy: { date: 'asc' },
    });
  }

  /** Upsert one player's assessment for one day. Tests/marks maps are merged
   *  so a "Test kuni" entry and a later "Baholash" on the same date coexist. */
  async upsertPlayerEval(
    userId: number,
    playerId: number,
    dto: UpsertPlayerEvalDto,
  ) {
    await this.assertPlayer(userId, playerId);
    const date = parseDate(dto.date);
    const existing = await this.prisma.playerEval.findUnique({
      where: { playerId_date: { playerId, date } },
    });
    const mergedTests = {
      ...((existing?.tests as Record<string, number>) ?? {}),
      ...(dto.tests ?? {}),
    };
    const mergedMarks = {
      ...((existing?.marks as Record<string, number>) ?? {}),
      ...(dto.marks ?? {}),
    };
    return this.prisma.playerEval.upsert({
      where: { playerId_date: { playerId, date } },
      create: {
        playerId,
        date,
        tests: (dto.tests ?? {}) as Prisma.InputJsonValue,
        marks: (dto.marks ?? {}) as Prisma.InputJsonValue,
        note: dto.note ?? null,
      },
      update: {
        tests: mergedTests as Prisma.InputJsonValue,
        marks: mergedMarks as Prisma.InputJsonValue,
        ...(dto.note !== undefined ? { note: dto.note ?? null } : {}),
      },
    });
  }

  async removePlayer(userId: number, playerId: number) {
    const player = await this.assertPlayer(userId, playerId);
    await this.prisma.$transaction((tx) => hidePlayers(tx, [playerId]));
    return player;
  }

  // ── Attendance ─────────────────────────────────────────────────────────
  async getAttendance(userId: number, teamId: number, dateStr: string) {
    await this.assertTeam(userId, teamId);
    const date = parseDate(dateStr);
    const [players, records] = await Promise.all([
      this.prisma.player.findMany({ where: { teamId, deletedAt: null }, orderBy: playerOrder }),
      this.prisma.attendance.findMany({ where: { teamId, date } }),
    ]);
    const byPlayer = new Map(records.map((r) => [r.playerId, r]));
    return {
      date: dateStr.slice(0, 10),
      players: players.map((p) => {
        const r = byPlayer.get(p.id);
        return {
          playerId: p.id,
          name: p.name,
          number: p.number,
          position: p.position,
          present: r?.present ?? false,
          why: r?.why ?? null,
          /** true when nothing was recorded for this player on this date yet */
          unmarked: !r,
        };
      }),
    };
  }

  async setAttendance(userId: number, teamId: number, dto: SetAttendanceDto) {
    await this.assertTeam(userId, teamId);
    const date = parseDate(dto.date);
    // only accept records for players that belong to this team
    const teamPlayerIds = new Set(
      (await this.prisma.player.findMany({ where: { teamId, deletedAt: null }, select: { id: true } })).map(
        (p) => p.id,
      ),
    );
    const valid = dto.records.filter((r) => teamPlayerIds.has(r.playerId));
    await this.prisma.$transaction(
      valid.map((r) =>
        this.prisma.attendance.upsert({
          where: { playerId_date: { playerId: r.playerId, date } },
          create: {
            teamId,
            playerId: r.playerId,
            date,
            present: r.present,
            why: r.why ?? null,
          },
          update: { present: r.present, why: r.why ?? null },
        }),
      ),
    );
    return this.getAttendance(userId, teamId, dto.date);
  }

  /** Attendance log (PF "Davomat jurnali"): per-date counts, newest first. */
  async attendanceLog(userId: number, teamId: number) {
    await this.assertTeam(userId, teamId);
    const rows = await this.prisma.attendance.findMany({
      where: { teamId, player: live },
      orderBy: { date: 'desc' },
      select: { date: true, present: true, why: true },
    });
    const byDate = new Map<
      string,
      { date: string; came: number; late: number; absent: number; excused: number }
    >();
    for (const r of rows) {
      const key = r.date.toISOString().slice(0, 10);
      const row =
        byDate.get(key) ??
        { date: key, came: 0, late: 0, absent: 0, excused: 0 };
      if (r.present) {
        if (r.why === 'late') row.late++;
        else row.came++;
      } else if (r.why) row.excused++;
      else row.absent++;
      byDate.set(key, row);
    }
    return [...byDate.values()];
  }
}
