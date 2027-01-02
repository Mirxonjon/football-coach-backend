import { TelegramButton } from './tell-telegram';

/** Buttons open the Mini App at a page of the site; Telegram takes only the public https address. */
const SITE = 'https://profootball.uz';
const DAY_MS = 86_400_000;
const TASHKENT_MS = 5 * 3_600_000;

export type Lang = 'uz' | 'ru';
/** The number of the Tashkent day a moment falls on. */
export const tashkentDay = (d: Date) => Math.floor((d.getTime() + TASHKENT_MS) / DAY_MS);
const isMonday = (day: number) => (day + 4) % 7 === 1; // 1970-01-01 was a Thursday

export interface ReminderState {
  /** the free trial, if the coach had one */
  trial: { startDate: Date; endDate: Date } | null;
  /** may open everything now: the trial, a subscription or a seat in an academy */
  paid: boolean;
  /** what the bot wrote before */
  sent: { kind: string; createdAt: Date }[];
}

/** What the bot writes to this coach today, if anything: one message a day, three in the trial, then one drill every Monday. */
export function dueReminder(s: ReminderState, now: Date): 'day2' | 'trial1' | 'trial0' | `w${number}` | null {
  const today = tashkentDay(now);
  if (s.sent.some((m) => tashkentDay(m.createdAt) === today)) return null;
  const was = (kind: string) => s.sent.some((m) => m.kind === kind);
  const { trial } = s;
  if (trial && trial.endDate > now) {
    const left = tashkentDay(trial.endDate) - today;
    if (left === 1) return was('trial1') ? null : 'trial1';
    if (left > 1 && tashkentDay(trial.startDate) < today) return was('day2') ? null : 'day2';
    return null;
  }
  // two days, so that a trial which ended after today's round is still told tomorrow
  if (trial && !s.paid && now.getTime() - trial.endDate.getTime() < 2 * DAY_MS && !was('trial0')) return 'trial0';
  return isMonday(today) && !was(`w${today}`) ? `w${today}` : null;
}

/** "U9–U12", "9–10", "U15+", "Pro" → the years; null when the coach wrote no age. */
export function ageRange(ages: unknown): [number, number] | null {
  if (typeof ages !== 'string') return null;
  if (/pro/i.test(ages)) return [18, 99];
  const n = (ages.match(/\d+/g) ?? []).map(Number).filter((x) => x >= 3 && x <= 99);
  if (!n.length) return null;
  return [n[0], ages.includes('+') ? 99 : Math.max(n[0], n[1] ?? n[0])];
}

/** The age band of ready plans ("9–10" … "Pro") nearest the middle of the coach's ages. */
export function planBand(ages: unknown, bands: string[]): string | undefined {
  const r = ageRange(ages);
  if (!r) return undefined;
  const mid = Math.floor((Math.min(r[0], 18) + Math.min(r[1], 18)) / 2);
  const off = (b: string) => { const [a, z] = ageRange(b) ?? [99, 99]; return mid < a ? a - mid : mid > z ? mid - z : 0; };
  return [...bands].sort((a, b) => off(a) - off(b))[0];
}

const button = (text: string, path: string): TelegramButton => ({ text, web_app: { url: SITE + path } });
/** /plans is not a Mini App page: /murabbiy signs the coach in first and then goes there. */
const plans = (l: Lang) => button(l === 'ru' ? 'Тарифы' : 'Tariflar', '/murabbiy?to=plans');
export const stopButton = (l: Lang) => button(l === 'ru' ? 'Отключить сообщения' : "Xabarlarni o'chirish", '/murabbiy?tg=stop');
const open = (l: Lang, uz: string, ru: string, path: string) => button(l === 'ru' ? ru : uz, path);

export interface Ready { key: string; ages: string; title: string; minutes: number }
export interface Weekly { id: number; title: string; minutes: number | null }

export function helloText(l: Lang) {
  return l === 'ru'
    ? { text: 'Готово! Pro Football будет присылать сюда готовые тренировки и напоминания.', buttons: [open(l, '', 'Открыть Pro Football', '/murabbiy'), stopButton(l)] }
    : { text: "Tayyor! Pro Football tayyor mashg'ulot va eslatmalarni shu yerga yuboradi.", buttons: [open(l, 'Pro Football saytini ochish', '', '/murabbiy'), stopButton(l)] };
}

/** The answer to Start: until now the bot said nothing. Parents use the same bot, by the link from their coach. */
export function startText(l: Lang) {
  return l === 'ru'
    ? { text: 'Здравствуйте! Pro Football помогает футбольным тренерам: выберите возраст группы и получите готовую тренировку с упражнениями и схемами.\n\nЕсли вы родитель, откройте ссылку, которую прислал тренер.', buttons: [open(l, '', 'Открыть Pro Football', '/murabbiy')] }
    : { text: "Assalomu alaykum! Pro Football futbol murabbiylariga yordam beradi: guruhingiz yoshini tanlang, mashqlari va chizmalari bilan tayyor mashg'ulot oling.\n\nOta-ona bo'lsangiz, murabbiy yuborgan havolani oching.", buttons: [open(l, 'Pro Football saytini ochish', '', '/murabbiy')] };
}

export function day2Text(l: Lang, name: string | null, plan: Ready | null) {
  const hi = l === 'ru' ? `Здравствуйте${name ? `, ${name}` : ''}!` : `Salom${name ? `, ${name}` : ''}!`;
  if (!plan) {
    return {
      text: l === 'ru'
        ? `${hi} Готовые тренировки ждут вас. Выберите возраст, откройте тренировку и выходите на поле.`
        : `${hi} Tayyor mashg'ulotlar sizni kutmoqda. Yoshni tanlang, mashg'ulotni ochib ko'ring va maydonga chiqing.`,
      buttons: [open(l, 'Mashg\'ulotni tanlash', 'Выбрать тренировку', '/sessions?plan=all'), stopButton(l)],
    };
  }
  const pro = /^pro$/i.test(plan.ages);
  const min = plan.minutes ? (l === 'ru' ? `, ${plan.minutes} минут` : `, ${plan.minutes} daqiqa`) : '';
  return {
    text: l === 'ru'
      ? `${hi} Готовая тренировка ${pro ? 'для профессиональной команды' : `для вашей группы ${plan.ages} лет`}: «${plan.title}»${min}. Откройте её и выходите на поле.`
      : `${hi} ${pro ? 'Professional jamoangiz' : `${plan.ages} yosh guruhingiz`} uchun tayyor mashg'ulot: «${plan.title}»${min}. Ochib ko'ring va maydonga chiqing.`,
    buttons: [open(l, "Mashg'ulotni ochish", 'Открыть тренировку', `/sessions?plan=${encodeURIComponent(plan.key)}`), stopButton(l)],
  };
}

export function trialText(l: Lang, over: boolean, freeDrills: number) {
  const text = over
    ? l === 'ru'
      ? `Бесплатный период закончился. Ваши данные сохранены, бесплатными остаются упражнения: ${freeDrills}. Чтобы продолжить, выберите тариф.`
      : `Bepul sinovingiz tugadi. Ma'lumotlaringiz saqlangan, ${freeDrills} ta mashq bepul qoladi. Davom etish uchun tarif tanlang.`
    : l === 'ru'
      ? 'Бесплатный период закончится завтра. Ваши данные сохранятся. Чтобы не прерываться, выберите тариф.'
      : "Bepul sinovingiz ertaga tugaydi. Ma'lumotlaringiz saqlanadi. Uzilib qolmasligi uchun tarif tanlang.";
  return { text, buttons: [plans(l), stopButton(l)] };
}

export function weeklyText(l: Lang, d: Weekly) {
  const min = d.minutes ? (l === 'ru' ? `, ${d.minutes} минут` : `, ${d.minutes} daqiqa`) : '';
  return {
    text: l === 'ru'
      ? `Упражнение недели: «${d.title}»${min}. Анимация и описание внутри.`
      : `Haftaning mashqi: «${d.title}»${min}. Animatsiyasi va tushuntirishi ichida.`,
    buttons: [open(l, 'Mashqni ochish', 'Открыть упражнение', `/drills/${d.id}`), stopButton(l)],
  };
}
