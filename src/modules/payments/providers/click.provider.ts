import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { open } from '@/common/helpers/sealed';
import { PaymentProvider, ChargeResult } from './payment-provider.interface';

/**
 * Click xato kodlarini foydalanuvchiga tushunarli matnga aylantiradi.
 * Ro'yxatda bo'lmagan kod uchun Click'ning o'z izohi (error_note) qaytadi —
 * u ham umumiy "Payment failed" dan ancha foydali.
 */
export function clickErrorText(
  errorCode?: string | null,
  errorNote?: string | null,
): string {
  const MAP: Record<string, string> = {
    '-125':
      "Click xizmati hali faollashtirilmagan — Click menejeri service'ni yoqishi kerak",
    '-5017': "Kartada mablag' yetarli emas",
    '-5014': "Karta bloklangan yoki to'lovga yopiq",
    '-404': 'Karta topilmadi yoki muddati tugagan',
  };
  return (
    MAP[String(errorCode ?? '')] ??
    errorNote ??
    "To'lov amalga oshmadi — keyinroq qayta urinib ko'ring"
  );
}

/**
 * Saqlangan karta tokeni "o'lgan" holat: Click tokenni endi tanimaydi
 * (muddati o'tgan, Click tomonda o'chirilgan yoki karta qayta chiqarilgan).
 * Bunda yagona yechim — kartani qayta qo'shish; shuning uchun chaqiruvchi kod
 * kartani avtomatik nofaol qilib, foydalanuvchiga aniq xabar beradi.
 */
export function isTokenDeadError(
  errorCode?: string | null,
  errorNote?: string | null,
): boolean {
  const code = String(errorCode ?? '');
  if (['-5019', '-404'].includes(code)) return true;
  // Only Click's own (negative) codes say something about the card. A plain HTTP 404 does not.
  if (!code.startsWith('-')) return false;
  const note = errorNote ?? '';
  return /токен|token|истек|истёк|expired/i.test(note) || (/карт|card/i.test(note) && /не найден|not found/i.test(note));
}

/**
 * Click.uz Merchant API client.
 *
 * Card tokenisation flow (two-step, user-driven):
 *   1) POST /card_token/request         → issues temporary card_token, triggers SMS to cardholder
 *   2) POST /card_token/verify          → confirms OTP, returns permanent card_token
 *   3) POST /card_token/{token}/payment → charges saved card (used by auto-pay cron & manual buy)
 *   4) DELETE /card_token/{service_id}/{token} → revoke
 *   5) GET /payment/status_by_mti/…, /payment/status/… → what happened to a payment
 *
 * Env:
 *   CLICK_BASE_URL        (default https://api.click.uz/v2/merchant)
 *   CLICK_MERCHANT_ID
 *   CLICK_SERVICE_ID
 *   CLICK_SECRET_KEY
 *   CLICK_MERCHANT_USER_ID
 */
const REQUEST_TIMEOUT_MS = 60_000;
/** Network errors after which the request surely did not reach Click. */
const NOT_SENT = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'];

@Injectable()
export class ClickProvider implements PaymentProvider {
  readonly name = 'click';
  private readonly logger = new Logger(ClickProvider.name);

  private readonly baseUrl = process.env.CLICK_BASE_URL || 'https://api.click.uz/v2/merchant';
  private readonly merchantId = process.env.CLICK_MERCHANT_ID || '';
  private readonly serviceId = process.env.CLICK_SERVICE_ID || '';
  private readonly secretKey = process.env.CLICK_SECRET_KEY || '';
  private readonly merchantUserId = process.env.CLICK_MERCHANT_USER_ID || '';

  private isConfigured() {
    return !!(this.merchantId && this.serviceId && this.secretKey && this.merchantUserId);
  }

  private authHeader(): Record<string, string> {
    // Click uses: timestamp + sha1(timestamp + secret_key)
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const digest = createHash('sha1')
      .update(timestamp + this.secretKey)
      .digest('hex');

    return {
      'Auth': `${this.merchantUserId}:${digest}:${timestamp}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
  }

  /**
   * Logga chiqarishdan oldin sezgir maydonlarni maskalaydi:
   * karta raqami → 860049******6777, sms_code → ***, card_token → birinchi 8 belgi.
   */
  private sanitize(raw: unknown): string {
    let s = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
    if (!s) return '';
    s = s.replace(/("card_number"\s*:\s*")(\d{6})\d+(\d{4})(")/g, '$1$2******$3$4');
    s = s.replace(/("sms_code"\s*:\s*")[^"]+(")/g, '$1***$2');
    s = s.replace(/(card_token\/\d+\/[A-Za-z0-9-]{8})[^\s"]*/g, '$1…');
    s = s.replace(/("card_token"\s*:\s*")([A-Za-z0-9-]{8})[^"]*(")/g, '$1$2…$3');
    return s;
  }

  private async request<T = any>(path: string, init: RequestInit): Promise<T> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException('Click merchant credentials are not configured');
    }
    const url = `${this.baseUrl}${path}`;
    const headers = { ...this.authHeader(), ...(init.headers || {}) };
    // Auth formati: <merchant_user_id>:<sha1 imzo>:<timestamp> — imzo maskalanadi.
    const [authUser, , authTs] = String((headers as any).Auth ?? '').split(':');
    // Har bir so'rov/javob logda ko'rinadi — to'lovni jonli kuzatish uchun.
    this.logger.log(
      `→ Click ${init.method ?? 'GET'} ${this.sanitize(path)} auth=${authUser}:***:${authTs} body=${this.sanitize(init.body)}`,
    );
    const res = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    const text = await res.text();
    this.logger.log(`← Click ${this.sanitize(path)} ${res.status} ${this.sanitize(text)}`);
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = { raw: text };
    }
    if (!res.ok || (json.error_code !== undefined && json.error_code !== 0)) {
      this.logger.warn(`Click ${this.sanitize(path)} failed: ${res.status} ${this.sanitize(text)}`);
      throw new BadRequestException({
        errorCode: json.error_code ?? res.status,
        errorMessage: json.error_note ?? res.statusText,
        // Click named the reason itself, or refused the request: nothing was charged.
        definite: json.error_code !== undefined || res.status < 500,
      });
    }
    return json as T;
  }

  // ─── Card tokenisation ───

  async requestCardToken(cardNumber: string, expireDate: string) {
    return this.request<{
      card_token: string;
      phone_number?: string;
      temporary?: number;
    }>('/card_token/request', {
      method: 'POST',
      body: JSON.stringify({
        service_id: Number(this.serviceId),
        card_number: cardNumber,
        expire_date: expireDate,
        temporary: 0,
      }),
    });
  }

  async verifyCardToken(cardToken: string, smsCode: string) {
    return this.request<{
      card_token: string;
      phone_number?: string;
      card_number?: string;
    }>('/card_token/verify', {
      method: 'POST',
      body: JSON.stringify({
        service_id: Number(this.serviceId),
        card_token: open(cardToken),
        sms_code: smsCode,
      }),
    });
  }

  async deleteCardToken(cardToken: string) {
    return this.request(`/card_token/${this.serviceId}/${encodeURIComponent(open(cardToken))}`, {
      method: 'DELETE',
    });
  }

  // ─── Charging saved card ───

  async charge(
    amount: number,
    cardToken: string,
    transactionParam: string,
  ): Promise<ChargeResult> {
    if (!this.isConfigured()) {
      // Allow dev environments to run without Click creds — fail loudly but structured.
      this.logger.warn('Click charge skipped — provider not configured');
      return {
        success: false,
        errorCode: 'click_not_configured',
        errorMessage: 'Click merchant credentials are not configured',
      };
    }
    try {
      const res = await this.request<{
        payment_id?: number;
        payment_status?: number;
        error_code?: number;
        error_note?: string;
      }>('/card_token/payment', {
        method: 'POST',
        body: JSON.stringify({
          service_id: Number(this.serviceId),
          card_token: open(cardToken),
          amount,
          // O'zgarmas kalit — qayta urinishda Click aynan shu to'lovni taniydi.
          transaction_parameter: transactionParam,
        }),
      });

      // Muvaffaqiyat mezoni — error_code aniq 0 (payment_status har doim ham
      // kelmaydi). Bo'sh yoki JSON bo'lmagan javob "to'landi" degani emas.
      if (res.error_code !== 0) {
        return { success: false, unknown: true, errorCode: 'no_error_code', errorMessage: 'Unexpected Click answer' };
      }
      const extId = res.payment_id ?? (res as any).click_trans_id;
      return { success: true, externalId: extId !== undefined ? String(extId) : undefined };
    } catch (err: any) {
      const body = err?.response ?? err?.getResponse?.() ?? {};
      return {
        success: false,
        unknown: !(body.definite ?? NOT_SENT.includes(err?.cause?.code)),
        errorCode: String(body?.errorCode ?? err?.status ?? 'click_error'),
        errorMessage: body?.errorMessage ?? err?.message ?? 'Click charge failed',
      };
    }
  }

  /**
   * What happened to the payment we sent with this `transaction_parameter`.
   * Click's docs do not list the payment_status values: 2 = paid, negative = error is what
   * integrations use, so everything else stays 'unknown' and nothing is decided on it.
   */
  async paymentStatus(
    transactionParam: string,
    createdAt: Date,
  ): Promise<{ state: 'paid' | 'failed' | 'unknown'; externalId?: string; errorCode?: string }> {
    if (!this.isConfigured()) return { state: 'unknown' };
    const day = new Date(createdAt.getTime() + 5 * 3_600_000).toISOString().slice(0, 10); // Tashkent date
    const found = await this.request<{ payment_id?: number }>(
      `/payment/status_by_mti/${this.serviceId}/${transactionParam}/${day}`,
      { method: 'GET' },
    );
    if (!found.payment_id) return { state: 'unknown' };
    const externalId = String(found.payment_id);
    const { payment_status: status } = await this.request<{ payment_status?: number }>(
      `/payment/status/${this.serviceId}/${externalId}`,
      { method: 'GET' },
    );
    if (status === 2) return { state: 'paid', externalId };
    if (typeof status === 'number' && status < 0) return { state: 'failed', externalId, errorCode: String(status) };
    return { state: 'unknown', externalId };
  }
}
