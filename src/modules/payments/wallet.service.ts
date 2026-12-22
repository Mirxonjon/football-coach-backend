import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '@/modules/prisma/prisma.service';
import { PaymentService } from './payment.service';
import { ConfirmTransactionDto } from '@/types/payments/confirm-transaction.dto';
import { WalletQueryDto } from '@/types/payments/wallet-query.dto';

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentService,
  ) {}

  async listTransactions(userId: number, query: WalletQueryDto) {
    const { page, limit } = query;
    const skip = (page - 1) * limit;

    const [data, total] = await Promise.all([
      this.prisma.walletTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: {
          id: true,
          amount: true,
          status: true,
          provider: true,
          externalId: true,
          errorCode: true,
          errorMessage: true,
          subscriptionsPlansId: true,
          createdAt: true,
        },
      }),
      this.prisma.walletTransaction.count({ where: { userId } }),
    ]);

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async confirmTransaction(txId: number, dto: ConfirmTransactionDto) {
    const tx = await this.prisma.walletTransaction.findUnique({
      where: { id: txId },
    });
    if (!tx) throw new NotFoundException('Transaction not found');
    if (tx.status !== 'PENDING') {
      throw new BadRequestException('Transaction is not PENDING');
    }

    const status = dto.status as 'SUCCESS' | 'FAILED';

    const done =
      status === 'SUCCESS'
        ? (await this.payments.settle(txId, dto.externalId)).settled
        : await this.payments.fail(txId, dto.errorCode, dto.errorMessage, dto.externalId);
    // Someone else (a second click, Click's callback) finished it in the meantime.
    if (!done) throw new BadRequestException('Transaction is not PENDING');

    this.logger.log(
      `Transaction ${txId} confirmed as ${status}`,
    );

    return this.prisma.walletTransaction.findUniqueOrThrow({ where: { id: txId } });
  }
}
