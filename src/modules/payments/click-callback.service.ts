import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '@/modules/prisma/prisma.service';
import { PaymentService } from './payment.service';

/**
 * Click SHOP-API callback'lari (Prepare action=0 / Complete action=1).
 *
 * card_token/payment orqali pul yechilganda ham Click o'z serveridan shu
 * endpointlarga so'rov yuboradi va to'g'ri javob kutadi. merchant_trans_id —
 * biz to'lovda `transaction_parameter` sifatida yuborgan WalletTransaction.id.
 *
 * Javob Click formatida qaytadi (ResponseInterceptor konvertisiz —
 * controller @Res() bilan to'g'ridan-to'g'ri yuboradi).
 */
@Injectable()
export class ClickCallbackService {
  private readonly logger = new Logger(ClickCallbackService.name);
  private readonly secretKey = process.env.CLICK_SECRET_KEY || '';
  private readonly serviceId = process.env.CLICK_SERVICE_ID || '';

  /**
   * Imzo: md5(click_trans_id + service_id + secret_key + merchant_trans_id +
   *          [merchant_prepare_id faqat action=1 da] + amount + action + sign_time)
   */
  private validSignature(data: any, action: number): boolean {
    // Without the key anyone could compute the signature.
    if (!this.secretKey) return false;
    if (this.serviceId && String(data.service_id) !== this.serviceId) return false;
    const {
      click_trans_id,
      service_id,
      merchant_trans_id,
      merchant_prepare_id,
      amount,
      sign_time,
      sign_string,
    } = data;
    const payload = `${click_trans_id}${service_id}${this.secretKey}${merchant_trans_id}${
      action === 1 ? (merchant_prepare_id ?? '') : ''
    }${amount}${action}${sign_time}`;
    const md5 = createHash('md5').update(payload).digest('hex');
    return md5 === String(sign_string ?? '').toLowerCase();
  }

  private async findTx(merchantTransId: unknown) {
    const id = parseInt(String(merchantTransId), 10);
    if (isNaN(id)) return null;
    return this.prisma.walletTransaction.findUnique({ where: { id } });
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentService,
  ) {}

  // ─── PREPARE (action = 0) ───
  async prepare(data: any) {
    const { click_trans_id, merchant_trans_id, amount } = data;
    this.logger.log(
      `Click PREPARE: click_trans_id=${click_trans_id} merchant_trans_id=${merchant_trans_id} amount=${amount}`,
    );

    if (!this.validSignature(data, 0)) {
      this.logger.warn(`Click PREPARE: imzo xato (merchant_trans_id=${merchant_trans_id})`);
      return { error: -1, error_note: 'SIGN CHECK FAILED' };
    }

    const tx = await this.findTx(merchant_trans_id);
    if (!tx) return { error: -6, error_note: 'Transaction not found' };
    if (tx.status === 'SUCCESS') return { error: -4, error_note: 'Already paid' };
    if (tx.status === 'FAILED') return { error: -9, error_note: 'Transaction cancelled' };

    if (Math.abs(tx.amount - parseFloat(amount)) > 0.01) {
      this.logger.warn(
        `Click PREPARE: summa mos emas (kutilgan ${tx.amount}, kelgan ${amount})`,
      );
      return { error: -2, error_note: 'Incorrect parameter amount' };
    }

    return {
      click_trans_id,
      merchant_trans_id,
      merchant_prepare_id: tx.id,
      error: 0,
      error_note: 'Success',
    };
  }

  // ─── COMPLETE (action = 1) ───
  async complete(data: any) {
    const { click_trans_id, merchant_trans_id, merchant_prepare_id, amount, error } = data;
    this.logger.log(
      `Click COMPLETE: click_trans_id=${click_trans_id} merchant_trans_id=${merchant_trans_id} error=${error}`,
    );

    if (!this.validSignature(data, 1)) {
      this.logger.warn(`Click COMPLETE: imzo xato (merchant_trans_id=${merchant_trans_id})`);
      return { error: -1, error_note: 'SIGN CHECK FAILED' };
    }

    const tx = await this.findTx(merchant_trans_id);
    // merchant_prepare_id — PREPARE'da biz bergan raqam, ya'ni shu to'lovning id'si.
    if (!tx || String(merchant_prepare_id) !== String(tx.id)) {
      return { error: -6, error_note: 'Transaction not found' };
    }

    // Qayta yuborilgan COMPLETE (bizda allaqachon SUCCESS) — Click uchun bu normal retry.
    if (tx.status === 'SUCCESS') {
      return {
        click_trans_id,
        merchant_trans_id,
        merchant_confirm_id: tx.id,
        error: -4,
        error_note: 'Already paid',
      };
    }

    if (Math.abs(tx.amount - parseFloat(amount)) > 0.01) {
      return { error: -2, error_note: 'Incorrect parameter amount' };
    }

    const code = Number(error ?? 0);
    if (Number.isNaN(code)) return { error: -8, error_note: 'Error in request' };
    if (code !== 0) await this.payments.fail(tx.id, String(error), 'Click tomonidan bekor qilindi');
    else await this.payments.settle(tx.id, String(click_trans_id ?? ''));

    // Bekor qilingan to'lovga Click hujjati bo'yicha javob -9.
    const { status } = await this.prisma.walletTransaction.findUniqueOrThrow({ where: { id: tx.id } });
    if (status !== 'SUCCESS') return { error: -9, error_note: 'Transaction cancelled' };

    return {
      click_trans_id,
      merchant_trans_id,
      merchant_confirm_id: tx.id,
      error: 0,
      error_note: 'Success',
    };
  }
}
