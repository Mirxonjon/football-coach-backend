import { ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import { AccessService } from '../access/access.service';
import { verifyInitData } from '../auth/telegram-init-data';
import { asDbId, withAccount } from '../murabbiy-sync/murabbiy-sync.service';
import { PrismaService } from '../prisma/prisma.service';
import { ParentAcceptDto, ParentLeaveDto, ParentPageDto, ParentSendDto } from '@/types/parents/parents.dto';
import { ParentLang, parentText } from './parent-text';

const MAX_PARENTS = 2;
const INVITE_DAYS = 14;
/** Messages a coach may send in 24 hours (a few groups, two parents each). */
const DAY_LIMIT = 500;

/** Parents in Telegram: a coach's link for one player, the parent's consent, and messages the coach sends. */
@Injectable()
export class ParentsService {
  private readonly logger = new Logger(ParentsService.name);
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}

  private async paid(userId: number) {
    if (!(await this.access.hasPaidAccess(userId))) throw new ForbiddenException('Premium is needed');
  }
  private token() {
    const t = process.env.TELEGRAM_BOT_TOKEN;
    if (!t) throw new ServiceUnavailableException('Telegram bot is not set up');
    return t;
  }
  private async coachName(userId: number) {
    const [profile, user] = await Promise.all([
      this.prisma.coachProfile.findUnique({ where: { userId } }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true, avatarUrl: true } }),
    ]);
    return String(withAccount(profile?.data, user).name ?? '');
  }

  // ── the coach's side (every query is scoped to the coach's own players) ──
  async list(userId: number) {
    const players = await this.prisma.player.findMany({
      where: { deletedAt: null, team: { userId }, parentLinks: { some: {} } },
      select: { id: true, pfKey: true, parentLinks: { select: { id: true, name: true, blocked: true, consentAt: true }, orderBy: { id: 'asc' } } },
    });
    return players.map((p) => ({ player: p.pfKey ?? `db-${p.id}`, parents: p.parentLinks }));
  }

  async invite(userId: number, key: string) {
    await this.paid(userId);
    const id = asDbId(key);
    const player = await this.prisma.player.findFirst({
      where: { deletedAt: null, team: { userId }, ...(id ? { id } : { pfKey: key }) },
      include: { parentInvite: true, _count: { select: { parentLinks: true } } },
    });
    if (!player) throw new NotFoundException('Player not found');
    if (player._count.parentLinks >= MAX_PARENTS) throw new ConflictException('Two parents are linked already');
    const old = player.parentInvite;
    if (old && old.expiresAt > new Date()) return { code: old.code, expiresAt: old.expiresAt }; // the same link for both parents
    const data = { code: crypto.randomBytes(18).toString('base64url'), expiresAt: new Date(Date.now() + INVITE_DAYS * 864e5) };
    await this.prisma.parentInvite.upsert({ where: { playerId: player.id }, create: { playerId: player.id, ...data }, update: data });
    return data;
  }

  async remove(userId: number, id: number) {
    const link = await this.prisma.parentLink.findFirst({ where: { id, player: { team: { userId } } } });
    if (!link) throw new NotFoundException('Parent not found');
    // the old link stops working too, or the removed person could join again
    await this.prisma.$transaction([
      this.prisma.parentLink.delete({ where: { id } }),
      this.prisma.parentInvite.deleteMany({ where: { playerId: link.playerId } }),
    ]);
    return { removed: true };
  }

  /** With `dry` returns the texts and who has had this message already; otherwise sends them. */
  async send(userId: number, dto: ParentSendDto) {
    await this.paid(userId);
    const items = new Map(dto.items.map((i) => [i.player, i]));
    const keys = [...items.keys()];
    const ids = keys.map(asDbId).filter((x): x is number => x !== null);
    const [players, coach] = await Promise.all([
      this.prisma.player.findMany({
        where: { deletedAt: null, team: { userId }, OR: [{ pfKey: { in: keys } }, { id: { in: ids } }] },
        include: {
          team: { select: { name: true } },
          parentLinks: true,
          parentMessages: { where: { type: dto.type, ref: dto.ref }, orderBy: { id: 'desc' }, take: 1, select: { createdAt: true } },
        },
      }),
      this.coachName(userId),
    ]);
    const all = players.flatMap((p) => {
      const key = p.pfKey ?? `db-${p.id}`;
      const item = items.get(key);
      const text = (l: string) => parentText(dto, item!, { child: p.name, group: p.team.name, coach }, l as ParentLang);
      return item && p.parentLinks.length && text('uz') ? [{ p, key, text }] : [];
    });
    if (dto.dry) {
      return all.map(({ p, key, text }) => ({
        player: key, parents: p.parentLinks.length, blocked: p.parentLinks.filter((l) => l.blocked).length,
        text: text(p.parentLinks[0].lang), sentAt: p.parentMessages[0]?.createdAt ?? null,
      }));
    }

    const token = this.token();
    const out = all.flatMap(({ p, text }) => p.parentLinks.map((link) => ({ playerId: p.id, link, text: text(link.lang)! })));
    const used = await this.prisma.parentMessage.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 864e5) } } });
    if (used + out.length > DAY_LIMIT) throw new HttpException('Too many messages today', 429);
    let sent = 0, blocked = 0, failed = 0;
    // Telegram takes about 30 messages a second
    for (let i = 0; i < out.length; i += 10) {
      await Promise.all(out.slice(i, i + 10).map(async (m) => {
        const r = await this.tell(token, m.link.telegramId, m.text);
        if (r === 'sent') {
          sent++;
          await this.prisma.parentMessage.create({ data: { userId, playerId: m.playerId, type: dto.type, ref: dto.ref } });
        } else if (r === 'blocked') blocked++;
        else failed++;
        if ((r === 'blocked') !== m.link.blocked && r !== 'failed') await this.prisma.parentLink.updateMany({ where: { id: m.link.id }, data: { blocked: r === 'blocked' } });
      }));
    }
    this.logger.log(`[PARENTS] ${dto.type} userId=${userId} sent=${sent} blocked=${blocked} failed=${failed}`);
    return { sent, blocked, failed };
  }

  private async tell(token: string, chat: string, text: string): Promise<'sent' | 'blocked' | 'failed'> {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }), signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    const body: any = res ? await res.json().catch(() => null) : null;
    if (body?.ok) return 'sent';
    this.logger.warn(`[PARENTS] sendMessage failed code=${body?.error_code} ${body?.description ?? 'no answer'}`);
    // 403: never started the bot or blocked it; 400 "chat not found": never opened it
    return body?.error_code === 403 || /chat not found/i.test(body?.description ?? '') ? 'blocked' : 'failed';
  }

  // ── the parent's side (who it is comes only from Telegram's signature) ──
  private parent(dto: ParentPageDto) {
    const u = verifyInitData(dto.initData, this.token());
    if (!u) throw new UnauthorizedException('Invalid Telegram data');
    return u;
  }
  private async openInvite(code?: string) {
    if (!code) return null;
    const inv = await this.prisma.parentInvite.findUnique({
      where: { code },
      include: { player: { include: { team: { select: { name: true, userId: true } }, parentLinks: { select: { telegramId: true } } } } },
    });
    return inv && inv.expiresAt > new Date() && !inv.player.deletedAt ? inv : null;
  }

  async page(dto: ParentPageDto) {
    const u = this.parent(dto);
    const [inv, links] = await Promise.all([
      this.openInvite(dto.code),
      this.prisma.parentLink.findMany({
        where: { telegramId: u.id, player: { deletedAt: null } }, orderBy: { id: 'asc' },
        select: { id: true, playerId: true, player: { select: { name: true, team: { select: { name: true, userId: true } } } } },
      }),
    ]);
    const children = await Promise.all(links.map(async (l) => ({ id: l.id, child: l.player.name, group: l.player.team.name, coach: await this.coachName(l.player.team.userId) })));
    const joined = !!inv && links.some((l) => l.playerId === inv.playerId);
    return {
      children,
      invite: inv && !joined
        ? { child: inv.player.name, group: inv.player.team.name, coach: await this.coachName(inv.player.team.userId), full: inv.player.parentLinks.length >= MAX_PARENTS }
        : null,
      expired: !!dto.code && !inv,
    };
  }

  /** The parent pressed "I agree". */
  async accept(dto: ParentAcceptDto) {
    const u = this.parent(dto);
    const inv = await this.openInvite(dto.code);
    if (!inv) throw new NotFoundException('This link no longer works');
    const name = [u.firstName, u.lastName].filter(Boolean).join(' ').slice(0, 200) || null;
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Player" WHERE id = ${inv.playerId} FOR UPDATE`; // two parents pressing at once
      const others = await tx.parentLink.count({ where: { playerId: inv.playerId, telegramId: { not: u.id } } });
      if (others >= MAX_PARENTS) throw new ConflictException('Two parents are linked already');
      await tx.parentLink.upsert({
        where: { playerId_telegramId: { playerId: inv.playerId, telegramId: u.id } },
        create: { playerId: inv.playerId, telegramId: u.id, name, lang: dto.lang },
        update: { name, lang: dto.lang, blocked: false, consentAt: new Date() },
      });
    });
    const hello = dto.lang === 'ru'
      ? 'Готово! Сообщения тренера о вашем ребёнке будут приходить сюда.'
      : "Tayyor! Farzandingiz haqida murabbiy yuborgan xabarlar shu yerga keladi.";
    const told = await this.tell(this.token(), u.id, hello);
    if (told === 'blocked') await this.prisma.parentLink.updateMany({ where: { playerId: inv.playerId, telegramId: u.id }, data: { blocked: true } });
    return { canWrite: told !== 'blocked' };
  }

  async leave(dto: ParentLeaveDto) {
    const u = this.parent(dto);
    const { count } = await this.prisma.parentLink.deleteMany({ where: { id: dto.id, telegramId: u.id } });
    if (!count) throw new NotFoundException('Not found');
    return { removed: true };
  }
}
