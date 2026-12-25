import { open, seal } from '@/common/helpers/sealed';
import { Injectable } from '@nestjs/common';
import { Prisma, SessionPhase } from '@prisma/client';
import { AccessService } from '../access/access.service';
import { PrismaService } from '../prisma/prisma.service';
import { hidePlayers } from '../team/team.service';
import { SyncKind, SyncRowDto } from '@/types/murabbiy-sync/murabbiy-sync.dto';

/**
 * Bridge between the PF app's item-level sync (syncCore Row: kind, id, data, deleted) and the
 * Coach Hub tables. The PF app keeps its own offline queue; the server only reads a full
 * snapshot and applies pushed rows. Every query is scoped to the signed-in coach.
 *
 * Ids: a PF id is stored in `pfKey`. Rows made outside PF (old Murabbiy pages, admin) have no
 * pfKey and are exposed as `db-<dbId>`; such an id is resolved back by primary key + owner.
 */
export interface SnapshotRow {
  kind: SyncKind;
  id: string;
  data: unknown;
  deleted: false;
  updated_at: number;
}

type Tx = Prisma.TransactionClient;
type Obj = Record<string, any>;

const PHASES: [string, SessionPhase][] = [
  ['warm', SessionPhase.WARMUP],
  ['main', SessionPhase.MAIN],
  ['cool', SessionPhase.COOLDOWN],
];
const PUSH_ORDER: SyncKind[] = ['groups', 'players', 'customDrills', 'sessions', 'evals', 'matches', 'ledger', 'ownTests', 'seasons', 'favorites', 'profile'];
/** Premium only: without it the coach still reads these, but every change is refused. Attendance lives in sessions, see `attendanceTouched`. */
const PREMIUM_KINDS: SyncKind[] = ['players', 'evals', 'matches', 'ledger', 'ownTests'];
const MAX_PHOTO = 300_000; // a PF photo is a ~20 KB JPEG data URL; this leaves room, blocks abuse
const MAX_JSON = 400_000;
const PUSH_LOCK = 4022; // pg advisory lock class (4021 = payments)
const MAX_GROUP = 200;
const MAX_KEY = 40; // pfKey column

// ── sanitizers: PF data comes from the browser, never trust its shape ──────
const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.slice(0, max) : null;
const int = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null;
export const day = (v: unknown): Date | null =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'))
    ? new Date(v + 'T00:00:00Z')
    : null;
const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | null =>
  list.includes(v as T) ? (v as T) : null;
export const photo = (v: unknown) =>
  typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= MAX_PHOTO ? v : null;
type Account = { firstName: string | null; lastName: string | null; avatarUrl: string | null };
const ACCOUNT = { firstName: true, lastName: true, avatarUrl: true } as const;
const avatar = (u: Account | null) => (u?.avatarUrl && /^https:\/\//.test(u.avatarUrl) ? u.avatarUrl : null);
/**
 * The coach's profile; the name and photo of the account (sign-up form, Google) fill it until the
 * coach sets their own. `photo: null` in the record = the coach removed the photo: none is shown.
 */
export const withAccount = (data: unknown, u: Account | null): Obj => {
  const { photo: ph, ...d } = (data ?? {}) as Obj;
  const name = str(d.name, 200) ?? str([u?.firstName, u?.lastName].map((x) => x?.trim()).filter(Boolean).join(' '), 200);
  const pic = ph === null ? null : photo(ph) ?? avatar(u);
  return { ...d, ...(name ? { name } : {}), ...(pic ? { photo: pic } : {}) };
};
export const numMap = (v: unknown): Record<string, number> | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(v as Obj))
    if (k.length <= 40 && typeof x === 'number' && Number.isFinite(x)) out[k] = x;
  return out;
};
const jsonObj = (v: unknown): Obj | null =>
  v && typeof v === 'object' && !Array.isArray(v) && JSON.stringify(v).length <= MAX_JSON ? (v as Obj) : null;
const list = (v: unknown, max = 100): Obj[] | null =>
  Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, max) : null;
/** Drop undefined/null so the snapshot matches what PF itself stores. */
const clean = (o: Obj) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
// PF ids are base36 (no '-'), so a db- prefix can never clash with one
const sId = (id: number) => `db-${id}`;
export const asDbId = (key: string) => (/^db-\d+$/.test(key) ? Number(key.slice(3)) : null);
const POS = ['GK', 'DF', 'MF', 'FW'] as const;
const WHY = ['late', 'ill', 'inj', 'exc'] as const;
const between = (v: unknown, lo: number, hi: number): number | null => {
  const n = int(v);
  return n === null || n < lo || n > hi ? null : n;
};
const INT4 = 2_147_483_647; // a bigger number would fail the whole push in the database
const ref = (v: unknown): string | null => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null);
/** A match as stored: only known fields with sane values; id, date and group live outside `data`. */
export const matchData = (d: Obj): Obj => {
  const nums = (v: unknown, lo: number, hi: number) =>
    Object.fromEntries(Object.entries(numMap(v) ?? {}).slice(0, 100).filter(([k, n]) => ref(k) && between(n, lo, hi) !== null));
  const clock = d.clock && typeof d.clock === 'object' ? (d.clock as Obj) : null;
  return clean({
    time: typeof d.time === 'string' && /^\d{2}:\d{2}$/.test(d.time) ? d.time : '',
    rival: str(d.rival, 200),
    place: str(d.place, 200),
    home: d.home !== false,
    kind: oneOf(d.kind, ['friendly', 'league', 'cup'] as const) ?? 'friendly',
    size: between(d.size, 7, 11) ?? 11,
    periods: between(d.periods, 1, 4) ?? 2,
    len: between(d.len, 1, 60) ?? 45,
    formation: typeof d.formation === 'string' && /^\d(-\d){1,4}$/.test(d.formation) ? d.formation : null,
    lineup: Array.isArray(d.lineup) ? d.lineup.slice(0, 11).map(ref) : [],
    out: Array.isArray(d.out) ? d.out.slice(0, 100).map(ref).filter(Boolean) : null,
    events: (list(d.events, 200) ?? []).flatMap((e) => {
      const id = ref(e.id);
      const t = oneOf(e.t, ['goal', 'against', 'sub', 'yellow', 'red'] as const);
      const m = between(e.m, 0, 240);
      return id && t && m !== null ? [clean({ id, t, m, p: ref(e.p), a: ref(e.a) })] : [];
    }),
    clock: clock ? clean({ p: between(clock.p, 0, 3) ?? 0, sec: between(clock.sec, 0, 86_400) ?? 0, at: between(clock.at, 0, 1e14) }) : null,
    done: d.done === true || null,
    end: between(d.end, 0, 240),
    us: between(d.us, 0, 99),
    them: between(d.them, 0, 99),
    mins: d.mins ? nums(d.mins, 0, 240) : null,
    marks: d.marks ? nums(d.marks, 1, 5) : null,
    notes: str(d.notes, 5000),
  });
};
/** A line of the fee ledger: a monthly fee from some month on, or a payment received. Null when it makes no sense. */
export const ledgerData = (d: Obj): Obj | null => {
  const month = (v: unknown) => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null);
  const player = ref(d?.player);
  const group = str(d?.group, 200);
  const sum = between(d?.sum, 0, 1e9);
  if (d?.t === 'fee') {
    const from = month(d.from);
    // a player's fee without a sum = the group's fee again
    return from && (player || (group && sum !== null)) ? clean({ t: 'fee', from, sum, ...(player ? { player } : { group }) }) : null;
  }
  const m = month(d?.month);
  if (d?.t !== 'pay' || !m || !player || !sum) return null;
  return clean({ t: 'pay', month: m, player, group, sum, date: iso(day(d.date)), how: oneOf(d.how, ['cash', 'card', 'click', 'payme'] as const) });
};
/** A field test the coach made. Results live in the assessments under the test's id. Null when it makes no sense. */
export const ownTestData = (d: Obj): Obj | null => {
  const name = str(typeof d?.name === 'string' ? d.name.trim() : null, 80);
  const area = oneOf(d?.area, ['phys', 'tech'] as const);
  const unit = oneOf(d?.unit, ['s', 'sm', 'm', 'marta', '/10'] as const);
  const better = oneOf(d?.better, ['low', 'high'] as const);
  return name && area && unit && better ? clean({ name, area, unit, better, how: str(d.how, 500), hidden: d.hidden === true || null }) : null;
};

@Injectable()
export class MurabbiySyncService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}

  // ── snapshot ────────────────────────────────────────────────────────────
  async snapshot(userId: number): Promise<SnapshotRow[]> {
    const p = this.prisma;
    const [teams, sessions, boards, favs, seasons, matches, ledger, ownTests, profile, user] = await Promise.all([
      p.team.findMany({ where: { userId, deletedAt: null }, include: { players: { where: { deletedAt: null }, include: { evals: true } } }, orderBy: { id: 'asc' } }),
      p.trainingSession.findMany({
        where: { userId },
        include: { items: { include: { drill: { select: { sourceId: true } } }, orderBy: { sequenceOrder: 'asc' } } },
        orderBy: { id: 'asc' },
      }),
      p.tacticBoard.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
      p.drillFavorite.findMany({ where: { userId }, include: { drill: { select: { sourceId: true } } } }),
      p.seasonPlan.findMany({ where: { userId, programKey: { not: null } }, orderBy: { id: 'asc' } }),
      p.match.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
      p.ledgerItem.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
      p.coachTest.findMany({ where: { userId }, orderBy: { id: 'asc' } }),
      p.coachProfile.findUnique({ where: { userId } }),
      p.user.findUnique({ where: { id: userId }, select: { ...ACCOUNT, createdAt: true } }),
    ]);
    const attendance = await p.attendance.findMany({ where: { team: { userId } } });

    const rows: SnapshotRow[] = [];
    const row = (kind: SyncKind, id: string, data: unknown, at: Date) =>
      rows.push({ kind, id, data, deleted: false, updated_at: at.getTime() });

    const teamName = new Map(teams.map((t) => [t.id, t.name]));
    const playerKey = new Map<number, string>();
    for (const t of teams) {
      row('groups', t.name, t.name, t.updatedAt);
      for (const pl of t.players) {
        const key = pl.pfKey ?? sId(pl.id);
        playerKey.set(pl.id, key);
        row('players', key, clean({
          id: key, name: pl.name, num: pl.number ?? 0, pos: pl.position ?? 'MF', group: t.name,
          born: pl.born, birth: iso(pl.birthDate), foot: pl.foot, sex: pl.sex, pos2: pl.position2,
          photo: pl.photo, joined: iso(pl.joined), phone: pl.phone, parentName: pl.parentName,
          parentPhone: pl.parentPhone, school: pl.school, medical: open(pl.medical), emergency: pl.emergency,
          goals: pl.goals, awards: pl.awards, note: pl.note,
        }), pl.updatedAt);
        for (const e of pl.evals) {
          const ek = e.pfKey ?? sId(e.id);
          row('evals', ek, clean({ id: ek, pid: key, date: iso(e.date), tests: e.tests, marks: e.marks, note: e.note }), e.updatedAt);
        }
      }
    }

    for (const s of sessions) {
      if (!s.scheduledDate) continue; // PF sessions always have a date
      const key = s.pfKey ?? sId(s.id);
      const date = iso(s.scheduledDate)!;
      const att: Record<string, boolean> = {};
      const attWhy: Record<string, string> = {};
      let at = s.updatedAt;
      for (const a of attendance) {
        if (a.teamId !== s.teamId || iso(a.date) !== date) continue;
        const pk = playerKey.get(a.playerId);
        if (!pk) continue;
        att[pk] = a.present;
        if (a.why) attWhy[pk] = a.why;
        if (a.updatedAt > at) at = a.updatedAt; // an attendance edit is an edit of the session
      }
      const phases: Record<string, string[]> = { warm: [], main: [], cool: [] };
      for (const it of s.items) {
        const k = it.drillKey ?? it.drill?.sourceId;
        const ph = PHASES.find(([, e]) => e === it.phase)?.[0];
        if (k && ph) phases[ph].push(k);
      }
      row('sessions', key, clean({
        id: key, date, time: s.scheduledTime ?? '', group: (s.teamId && teamName.get(s.teamId)) || '',
        goal: s.title, notes: s.notes, phases, att, attWhy: Object.keys(attWhy).length ? attWhy : undefined,
        tasks: s.tasks, place: s.place, equip: s.equipment,
      }), at);
    }

    for (const b of boards) {
      const d = b.data as Obj;
      if (!d || typeof d !== 'object' || !d.name) continue; // old-format boards are not PF drills
      const key = b.pfKey ?? sId(b.id);
      const { fav, ...drill } = d;
      row('customDrills', key, { ...drill, id: key }, b.updatedAt);
      if (fav) row('favorites', key, key, b.updatedAt);
    }
    for (const f of favs) if (f.drill.sourceId) row('favorites', f.drill.sourceId, f.drill.sourceId, f.createdAt);

    for (const sp of seasons) {
      const key = sp.pfKey ?? sId(sp.id);
      row('seasons', key, clean({
        id: key, program: sp.programKey, group: (sp.teamId && teamName.get(sp.teamId)) || '',
        start: iso(sp.startDate), blockWeeks: sp.blockWeeks, repeat: sp.repeat || undefined,
      }), sp.updatedAt);
    }
    for (const m of matches)
      row('matches', m.pfKey, { ...(m.data as Obj), id: m.pfKey, date: iso(m.date), group: (m.teamId && teamName.get(m.teamId)) || '' }, m.updatedAt);
    for (const l of ledger) row('ledger', l.pfKey, { ...(l.data as Obj), id: l.pfKey }, l.updatedAt);
    for (const x of ownTests) row('ownTests', x.pfKey, { ...(x.data as Obj), id: x.pfKey }, x.updatedAt);
    const me = withAccount(profile?.data, user);
    if (profile || me.name || me.photo) row('profile', 'me', { ...me, id: 'me' }, profile?.updatedAt ?? user!.createdAt);
    return rows;
  }

  // ── home page card ──────────────────────────────────────────────────────
  /** Counts the same rows the snapshot sends, without loading them. */
  async summary(userId: number) {
    const p = this.prisma;
    const [profile, user, sessions, players, drills] = await Promise.all([
      p.coachProfile.findUnique({ where: { userId } }),
      p.user.findUnique({ where: { id: userId }, select: ACCOUNT }),
      p.trainingSession.count({ where: { userId, scheduledDate: { not: null } } }),
      p.player.count({ where: { deletedAt: null, team: { userId, deletedAt: null } } }),
      p.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "TacticBoard" WHERE "userId" = ${userId} AND "data" -> 'name' IS NOT NULL`,
    ]);
    const d = withAccount(profile?.data, user);
    return {
      name: str(d.name, 200),
      club: str(d.club, 200),
      photo: (d.photo as string) ?? null,
      sessions,
      players,
      drills: drills[0].n,
    };
  }

  // ── push ────────────────────────────────────────────────────────────────
  async push(userId: number, rows: SyncRowDto[]) {
    const ordered = [...rows].sort((a, b) => PUSH_ORDER.indexOf(a.kind) - PUSH_ORDER.indexOf(b.kind));
    const paid = await this.access.hasPaidAccess(userId);
    return this.prisma.$transaction(
      async (tx) => {
        // two pushes of one coach (double tap, two tabs) run one after the other, or each would create the same new player
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PUSH_LOCK}::int, ${userId}::int)`;
        const ctx = new PushCtx(tx, userId, paid);
        let applied = 0;
        for (const r of ordered) if (await ctx.apply(r)) applied++;
        // `at`: every version written by this push is not newer than this server time
        return { applied, rejected: ctx.rejected, at: Date.now() };
      },
      { timeout: 30_000 },
    );
  }
}

/** One push = one transaction: either every row lands, or none does. */
class PushCtx {
  private teams = new Map<string, number>();
  /** rows the server cannot store as they are: the app tells the coach they were not saved */
  readonly rejected: { kind: SyncKind; id: string }[] = [];
  private row: SyncRowDto;
  constructor(private tx: Tx, private userId: number, private paid: boolean) {}

  private refuse(): false {
    this.rejected.push({ kind: this.row.kind, id: this.row.id });
    return false;
  }

  async apply(r: SyncRowDto): Promise<boolean> {
    this.row = r;
    if (!r.deleted && r.kind !== 'favorites' && r.id.length > (r.kind === 'groups' ? MAX_GROUP : MAX_KEY)) return this.refuse();
    if (!this.paid && PREMIUM_KINDS.includes(r.kind)) return this.refuse();
    switch (r.kind) {
      case 'groups': return r.deleted ? Promise.resolve(false) : this.team(String(r.data ?? r.id)).then(() => true); // PF never deletes a group
      case 'players': return r.deleted ? this.delPlayer(r.id) : this.player(r.id, r.data as Obj);
      case 'customDrills': return r.deleted ? this.delBoard(r.id) : this.board(r.id, r.data as Obj);
      case 'sessions': return r.deleted ? this.delSession(r.id) : this.session(r.id, r.data as Obj);
      case 'evals': return r.deleted ? this.delEval(r.id) : this.evaluation(r.id, r.data as Obj);
      case 'matches': return r.deleted ? this.delMatch(r.id) : this.match(r.id, r.data as Obj);
      case 'ledger': return r.deleted ? this.delLedger(r.id) : this.ledger(r.id, r.data as Obj);
      case 'ownTests': return r.deleted ? this.delOwnTest(r.id) : this.ownTest(r.id, r.data as Obj);
      case 'seasons': return r.deleted ? this.delSeason(r.id) : this.season(r.id, r.data as Obj);
      case 'favorites': return this.favorite(r.id, !r.deleted);
      case 'profile': return r.deleted ? Promise.resolve(false) : this.profile(r.data as Obj);
    }
  }

  // ── lookups (always scoped to the coach) ──
  private async team(name: string | null): Promise<number | null> {
    const n = str(name, MAX_GROUP);
    if (!n) return null;
    if (this.teams.has(n)) return this.teams.get(n)!;
    const t =
      (await this.tx.team.findFirst({ where: { userId: this.userId, name: n, deletedAt: null }, orderBy: { id: 'asc' } })) ??
      (await this.tx.team.create({ data: { userId: this.userId, name: n } }));
    this.teams.set(n, t.id);
    return t.id;
  }
  private findPlayer(key: string) {
    const id = asDbId(key);
    return this.tx.player.findFirst({ where: { deletedAt: null, team: { userId: this.userId }, ...(id ? { id } : { pfKey: key }) } });
  }
  private findSession(key: string) {
    const id = asDbId(key);
    return this.tx.trainingSession.findFirst({ where: { userId: this.userId, ...(id ? { id } : { pfKey: key }) } });
  }
  private findBoard(key: string) {
    const id = asDbId(key);
    return this.tx.tacticBoard.findFirst({ where: { userId: this.userId, ...(id ? { id } : { pfKey: key }) } });
  }

  // ── players ──
  private async player(key: string, d: Obj): Promise<boolean> {
    if (!d || !str(d.name, 200)) return this.refuse();
    const teamId = await this.team(d.group);
    if (!teamId) return this.refuse();
    const goals = list(d.goals);
    const awards = list(d.awards);
    const data = {
      teamId,
      name: str(d.name, 200)!,
      number: between(d.num, -INT4, INT4),
      position: oneOf(d.pos, POS),
      position2: oneOf(d.pos2, POS),
      birthDate: day(d.birth),
      born: between(d.born, -INT4, INT4),
      foot: oneOf(d.foot, ['R', 'L', 'B'] as const),
      sex: oneOf(d.sex, ['m', 'f'] as const),
      photo: photo(d.photo),
      joined: day(d.joined),
      phone: str(d.phone, 40),
      parentName: str(d.parentName ?? d.parent, 200),
      parentPhone: str(d.parentPhone, 40),
      school: str(d.school, 200),
      medical: seal(str(d.medical, 5000)),
      emergency: str(d.emergency, 300),
      note: str(d.note, 5000),
      goals: goals ? (goals as Prisma.InputJsonValue) : Prisma.DbNull,
      awards: awards ? (awards as Prisma.InputJsonValue) : Prisma.DbNull,
    };
    const ex =
      (await this.findPlayer(key)) ??
      // deleted here but edited on another device: the player comes back, now together with the history
      (asDbId(key) ? null : await this.tx.player.findFirst({ where: { team: { userId: this.userId }, pfKey: key }, orderBy: { id: 'desc' } }));
    if (!ex && asDbId(key)) return false; // deleted on the server meanwhile: the deletion wins
    if (ex) await this.tx.player.update({ where: { id: ex.id }, data: { ...data, deletedAt: null } });
    else await this.tx.player.create({ data: { ...data, pfKey: key.slice(0, 40) } });
    return true;
  }
  private async delPlayer(key: string) {
    const ex = await this.findPlayer(key);
    if (ex) await hidePlayers(this.tx, [ex.id]);
    return !!ex;
  }

  // ── coach's own drills (tactic boards) ──
  private async board(key: string, d: Obj): Promise<boolean> {
    const drill = jsonObj(d);
    if (!drill) return this.refuse();
    const { id: _id, ...rest } = drill;
    const ex = await this.findBoard(key);
    if (!ex && asDbId(key)) return false; // deleted on the server meanwhile: the deletion wins
    const fav = ex ? !!(ex.data as Obj)?.fav : false; // the favourite flag lives on the board, keep it
    const data = { ...rest, ...(fav ? { fav: true } : {}) } as Prisma.InputJsonValue;
    const title = str(drill.name?.uz ?? drill.name?.ru, 200) ?? 'Mashq';
    if (ex) await this.tx.tacticBoard.update({ where: { id: ex.id }, data: { data, title } });
    else await this.tx.tacticBoard.create({ data: { userId: this.userId, pfKey: key.slice(0, 40), data, title } });
    return true;
  }
  private async delBoard(key: string) {
    const ex = await this.findBoard(key);
    if (ex) await this.tx.tacticBoard.delete({ where: { id: ex.id } });
    return !!ex;
  }

  // ── sessions + their attendance ──
  private async session(key: string, d: Obj): Promise<boolean> {
    const date = day(d?.date);
    if (!date) return this.refuse();
    const ex = await this.findSession(key);
    if (!ex && asDbId(key)) return false; // deleted on the server meanwhile: the deletion wins
    const teamId = await this.team(d.group);
    if (!this.paid && (await this.attendanceTouched(ex, teamId, date, d))) return this.refuse();
    const fields = {
      title: str(d.goal, 200) ?? "Mashg'ulot",
      teamId,
      scheduledDate: date,
      scheduledTime: typeof d.time === 'string' && /^\d{2}:\d{2}$/.test(d.time) ? d.time : null,
      notes: str(d.notes, 5000),
      tasks: str(d.tasks, 5000),
      place: str(d.place, 200),
      equipment: str(d.equip, 300),
    };
    const s = ex
      ? await this.tx.trainingSession.update({ where: { id: ex.id }, data: fields })
      : await this.tx.trainingSession.create({ data: { ...fields, userId: this.userId, pfKey: key.slice(0, 40) } });

    // Drill items: replace the PF-made ones; text-only items made elsewhere are kept.
    await this.tx.trainingSessionItem.deleteMany({
      where: { sessionId: s.id, OR: [{ drillKey: { not: null } }, { drillId: { not: null } }] },
    });
    const keys = PHASES.flatMap(([ph]) => (Array.isArray(d.phases?.[ph]) ? d.phases[ph] : []).filter((k: unknown) => typeof k === 'string'));
    const lib = await this.tx.drill.findMany({ where: { sourceId: { in: keys } }, select: { id: true, sourceId: true } });
    const libId = new Map(lib.map((x) => [x.sourceId, x.id]));
    let seq = 0;
    const items: Prisma.TrainingSessionItemCreateManyInput[] = [];
    for (const [ph, phase] of PHASES)
      for (const k of Array.isArray(d.phases?.[ph]) ? d.phases[ph] : [])
        if (typeof k === 'string' && k.length <= 60)
          items.push({ sessionId: s.id, phase, drillKey: k, drillId: libId.get(k) ?? null, sequenceOrder: seq++ });
    if (items.length) await this.tx.trainingSessionItem.createMany({ data: items });

    // shortcut: attendance is stored per player + day (existing unique key), so two sessions of one group on the same day share it.
    if (teamId && d.att && typeof d.att === 'object') {
      for (const [pk, present] of Object.entries(d.att as Obj)) {
        if (typeof present !== 'boolean') continue;
        const pl = await this.findPlayer(pk);
        if (!pl) continue;
        const why = oneOf(d.attWhy?.[pk], WHY);
        await this.tx.attendance.upsert({
          where: { playerId_date: { playerId: pl.id, date } },
          create: { teamId, playerId: pl.id, date, present, why },
          update: { teamId, present, why },
        });
      }
    }
    // Marks the coach took off. Only the ones named by the app: a mark that is merely absent may come from another device.
    if (Array.isArray(d.attDel))
      for (const pk of d.attDel.slice(0, 200)) {
        if (typeof pk !== 'string' || typeof d.att?.[pk] === 'boolean') continue;
        const pl = await this.findPlayer(pk);
        if (pl) await this.tx.attendance.deleteMany({ where: { playerId: pl.id, date } });
      }
    return true;
  }
  /** Would saving this session change attendance? Compared with what is stored: the app always sends the marks along. */
  private async attendanceTouched(ex: { teamId: number | null; scheduledDate: Date | null } | null, teamId: number | null, date: Date, d: Obj): Promise<boolean> {
    // moving a session to another day or group leaves its marks behind
    if (ex && (ex.teamId !== teamId || ex.scheduledDate?.getTime() !== date.getTime()) && (await this.hasAttendance(ex))) return true;
    const stored = new Map((await this.tx.attendance.findMany({ where: { date, player: { team: { userId: this.userId } } } })).map((a) => [a.playerId, a]));
    for (const [pk, present] of Object.entries((d.att ?? {}) as Obj)) {
      if (typeof present !== 'boolean') continue;
      const pl = await this.findPlayer(pk);
      const old = pl && stored.get(pl.id);
      if (pl && (!old || old.present !== present || old.why !== oneOf(d.attWhy?.[pk], WHY))) return true;
    }
    for (const pk of Array.isArray(d.attDel) ? d.attDel.slice(0, 200) : []) {
      if (typeof pk !== 'string' || typeof d.att?.[pk] === 'boolean') continue;
      const pl = await this.findPlayer(pk);
      if (pl && stored.has(pl.id)) return true;
    }
    return false;
  }
  private async hasAttendance(s: { teamId: number | null; scheduledDate: Date | null }) {
    return !!s.teamId && !!s.scheduledDate && (await this.tx.attendance.count({ where: { teamId: s.teamId, date: s.scheduledDate } })) > 0;
  }
  private async delSession(key: string) {
    const ex = await this.findSession(key);
    if (!ex) return false;
    if (!this.paid && (await this.hasAttendance(ex))) return this.refuse();
    await this.tx.trainingSession.delete({ where: { id: ex.id } });
    // its attendance goes too, unless another session of the group is on that day
    if (ex.teamId && ex.scheduledDate) {
      const other = await this.tx.trainingSession.count({ where: { userId: this.userId, teamId: ex.teamId, scheduledDate: ex.scheduledDate } });
      if (!other) await this.tx.attendance.deleteMany({ where: { teamId: ex.teamId, date: ex.scheduledDate } });
    }
    return true;
  }

  // ── player assessments ──
  private async evaluation(key: string, d: Obj): Promise<boolean> {
    const date = day(d?.date);
    const pl = typeof d?.pid === 'string' ? await this.findPlayer(d.pid) : null;
    if (!date) return this.refuse();
    if (!pl) return false; // the player was deleted meanwhile
    const dbId = asDbId(key);
    const own = await this.tx.playerEval.findFirst({
      where: { player: { team: { userId: this.userId } }, ...(dbId ? { id: dbId } : { pfKey: key }) },
    });
    const clash = await this.tx.playerEval.findUnique({ where: { playerId_date: { playerId: pl.id, date } } });
    let tests = numMap(d.tests);
    let marks = numMap(d.marks);
    let note = str(d.note, 5000);
    // Another device assessed the same player that day and this one has not seen it: keep both, the values sent now win.
    const unseen = clash && (own?.id !== clash.id || (this.row.base !== undefined && clash.updatedAt.getTime() > this.row.base));
    if (unseen) {
      tests = { ...(numMap(clash.tests) ?? {}), ...(tests ?? {}) };
      marks = { ...(numMap(clash.marks) ?? {}), ...(marks ?? {}) };
      note ??= clash.note;
    }
    const data = {
      playerId: pl.id,
      date,
      tests: tests ? (tests as Prisma.InputJsonValue) : Prisma.DbNull,
      marks: marks ? (marks as Prisma.InputJsonValue) : Prisma.DbNull,
      note,
      pfKey: key.slice(0, 40),
    };
    // one assessment per player and day (unique key): an edit landing on another day's row merges into it
    if (!own && dbId) return false; // deleted on the server meanwhile
    const target = clash ?? own;
    if (own && clash && own.id !== clash.id) await this.tx.playerEval.delete({ where: { id: own.id } });
    if (target) await this.tx.playerEval.update({ where: { id: target.id }, data });
    else await this.tx.playerEval.create({ data });
    return true;
  }
  private async delEval(key: string) {
    const dbId = asDbId(key);
    const ex = await this.tx.playerEval.findFirst({
      where: { player: { team: { userId: this.userId } }, ...(dbId ? { id: dbId } : { pfKey: key }) },
      include: { player: { select: { deletedAt: true } } },
    });
    // removing a player also sends the removal of their assessments: a deleted player's history is kept
    if (ex && !ex.player.deletedAt) await this.tx.playerEval.delete({ where: { id: ex.id } });
    return !!ex;
  }

  // ── matches ──
  private async match(key: string, d: Obj): Promise<boolean> {
    const date = day(d?.date);
    if (!date || !ref(key)) return this.refuse();
    const where = { userId_pfKey: { userId: this.userId, pfKey: key } };
    const data = { date, teamId: await this.team(d.group), data: matchData(d) as Prisma.InputJsonValue };
    await this.tx.match.upsert({ where, create: { ...data, userId: this.userId, pfKey: key }, update: data });
    return true;
  }
  private async delMatch(key: string) {
    return (await this.tx.match.deleteMany({ where: { userId: this.userId, pfKey: key } })).count > 0;
  }

  // ── group fees ──
  private async ledger(key: string, d: Obj): Promise<boolean> {
    const data = ledgerData(d) as Prisma.InputJsonValue | null;
    if (!data || !ref(key)) return this.refuse();
    const where = { userId_pfKey: { userId: this.userId, pfKey: key } };
    await this.tx.ledgerItem.upsert({ where, create: { userId: this.userId, pfKey: key, data }, update: { data } });
    return true;
  }
  private async delLedger(key: string) {
    return (await this.tx.ledgerItem.deleteMany({ where: { userId: this.userId, pfKey: key } })).count > 0;
  }

  // ── the coach's own tests ──
  private async ownTest(key: string, d: Obj): Promise<boolean> {
    const data = ownTestData(d) as Prisma.InputJsonValue | null;
    if (!data || !ref(key)) return this.refuse();
    const where = { userId_pfKey: { userId: this.userId, pfKey: key } };
    await this.tx.coachTest.upsert({ where, create: { userId: this.userId, pfKey: key, data }, update: { data } });
    return true;
  }
  private async delOwnTest(key: string) {
    return (await this.tx.coachTest.deleteMany({ where: { userId: this.userId, pfKey: key } })).count > 0;
  }

  // ── season plans ──
  private async season(key: string, d: Obj): Promise<boolean> {
    const program = str(d?.program, 40);
    if (!program) return this.refuse();
    const data = {
      programKey: program,
      teamId: await this.team(d.group),
      startDate: day(d.start),
      blockWeeks: between(d.blockWeeks, 0, INT4),
      repeat: d.repeat === true,
    };
    const dbId = asDbId(key);
    const ex = await this.tx.seasonPlan.findFirst({ where: { userId: this.userId, ...(dbId ? { id: dbId } : { pfKey: key }) } });
    if (!ex && asDbId(key)) return false; // deleted on the server meanwhile: the deletion wins
    if (ex) await this.tx.seasonPlan.update({ where: { id: ex.id }, data });
    else await this.tx.seasonPlan.create({ data: { ...data, userId: this.userId, pfKey: key.slice(0, 40) } });
    return true;
  }
  private async delSeason(key: string) {
    const dbId = asDbId(key);
    const ex = await this.tx.seasonPlan.findFirst({ where: { userId: this.userId, ...(dbId ? { id: dbId } : { pfKey: key }) } });
    if (ex) await this.tx.seasonPlan.delete({ where: { id: ex.id } });
    return !!ex;
  }

  // ── favourites: library drills in DrillFavorite, own drills as a flag on the board ──
  private async favorite(key: string, on: boolean): Promise<boolean> {
    const drill = await this.tx.drill.findUnique({ where: { sourceId: key }, select: { id: true } });
    if (drill) {
      const where = { userId_drillId: { userId: this.userId, drillId: drill.id } };
      if (on) await this.tx.drillFavorite.upsert({ where, create: { userId: this.userId, drillId: drill.id }, update: {} });
      else await this.tx.drillFavorite.deleteMany({ where: { userId: this.userId, drillId: drill.id } });
      return true;
    }
    const board = await this.findBoard(key);
    if (!board) return false;
    const { fav: _f, ...rest } = (board.data as Obj) ?? {};
    await this.tx.tacticBoard.update({ where: { id: board.id }, data: { data: (on ? { ...rest, fav: true } : rest) as Prisma.InputJsonValue } });
    return true;
  }

  // ── coach profile ──
  private async profile(d: Obj): Promise<boolean> {
    const p = jsonObj(d);
    if (!p) return this.refuse();
    const { id: _id, photo: ph, ...rest } = p;
    // no photo in the edit while the account has one = the coach removed it; the account's own link is not copied
    const removed = !ph && avatar(await this.tx.user.findUnique({ where: { id: this.userId }, select: ACCOUNT }));
    const data = { ...rest, ...(photo(ph) ? { photo: ph } : removed ? { photo: null } : {}) } as Prisma.InputJsonValue;
    await this.tx.coachProfile.upsert({ where: { userId: this.userId }, create: { userId: this.userId, data }, update: { data } });
    return true;
  }
}
