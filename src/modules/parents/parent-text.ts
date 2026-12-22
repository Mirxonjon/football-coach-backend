import { ParentItemDto, ParentSendDto } from '@/types/parents/parents.dto';

export type ParentLang = 'uz' | 'ru';
/** Opens the parent's page (their children, "stop messages") inside Telegram. */
export const PARENT_URL = 'https://t.me/ProFootballUzBot?startapp=parent';

const MONTHS = {
  uz: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
};
const MONTHS_RU = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];

/** Names typed by a coach: one line, and nothing Telegram would turn into a link or a mention. */
export const plain = (s: string | null | undefined, max = 100) =>
  (s ?? '').replace(/\s+/g, ' ').replace(/[@/\\<>]/g, ' ').replace(/([\p{L}\p{N}])\.(?=\p{L}{2})/gu, '$1. ').replace(/ {2,}/g, ' ').trim().slice(0, max);

const day = (d: string, l: ParentLang) => {
  const [, m, n] = d.split('-').map(Number);
  return l === 'ru' ? `${n} ${MONTHS.ru[m - 1]}` : `${n}-${MONTHS.uz[m - 1]}`;
};
const money = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');

/** The message about one player, or null when a fact it needs is missing. */
export function parentText(d: ParentSendDto, i: ParentItemDto, who: { child: string; group: string; coach: string }, l: ParentLang): string | null {
  const ru = l === 'ru';
  const child = plain(who.child), group = plain(who.group, 40), rival = plain(d.rival), place = plain(d.place);
  const lines: string[] = [];
  if (d.type === 'att') {
    if (!i.state || !d.date) return null;
    const what = ru
      ? { yes: 'на тренировке ✅', late: 'на тренировке, пришёл(-шла) с опозданием', no: 'на тренировке не было' }[i.state]
      : { yes: "mashg'ulotga keldi ✅", late: "mashg'ulotga kechikib keldi", no: "mashg'ulotga kelmadi" }[i.state];
    lines.push(`⚽ ${group} · ${day(d.date, l)}${d.time ? `, ${d.time}` : ''}`, `${child}: ${what}`);
  } else if (d.type === 'match') {
    if (!rival || !d.date) return null;
    lines.push(ru ? '⚽ Скоро матч' : "⚽ Yaqinda o'yin", `${group} – ${rival}`, `${ru ? 'Когда' : 'Vaqti'}: ${day(d.date, l)}${d.time ? `, ${d.time}` : ''}`);
    if (place) lines.push(`${ru ? 'Где' : 'Joyi'}: ${place}`);
    lines.push(`${ru ? 'Ребёнок' : 'Farzandingiz'}: ${child}`);
  } else if (d.type === 'result') {
    if (!rival || d.us === undefined || d.them === undefined) return null;
    const n = [
      i.mins !== undefined && (ru ? `${i.mins} мин. на поле` : `${i.mins} daqiqa o'ynadi`),
      i.goals && (ru ? `голы: ${i.goals}` : `${i.goals} ta gol`),
      i.assists && (ru ? `передачи: ${i.assists}` : `${i.assists} ta golli uzatma`),
    ].filter(Boolean).join(', ');
    lines.push(`⚽ ${group} – ${rival} ${d.us}:${d.them}${d.date ? ` · ${day(d.date, l)}` : ''}`, n ? `${child}: ${n}` : child);
  } else {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(d.ref);
    if (!m || !i.sum) return null;
    lines.push(
      ru ? '💳 Напоминание об оплате' : "💳 To'lov eslatmasi",
      ru ? `${child}, группа ${group}, ${MONTHS_RU[+m[2] - 1]} ${m[1]}` : `${child}, ${group} guruhi, ${m[1]}-yil ${MONTHS.uz[+m[2] - 1]}`,
      ru ? `Осталось оплатить: ${money(i.sum)} сум. Оплата передаётся тренеру, не через бота.` : `To'lanishi kerak: ${money(i.sum)} so'm. To'lov murabbiyga beriladi, bot orqali emas.`,
    );
  }
  lines.push('', `${ru ? 'Тренер' : 'Murabbiy'}: ${plain(who.coach) || 'Pro Football'}`, `${ru ? 'Отключить сообщения' : "Xabarlarni o'chirish"}: ${PARENT_URL}`);
  return lines.join('\n');
}
