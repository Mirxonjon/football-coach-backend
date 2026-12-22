import { Module } from '@nestjs/common';
import { PrismaModule } from '@/modules/prisma/prisma.module';
import { CardsController } from './cards.controller';
import { CardsService } from './cards.service';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';
import { PaymentService } from './payment.service';
import { ClickCallbackController } from './click-callback.controller';
import { ClickCallbackService } from './click-callback.service';
import { InternalPaymentProvider } from './providers/internal.provider';
import { ClickProvider } from './providers/click.provider';

@Module({
  imports: [PrismaModule],
  controllers: [CardsController, WalletController, ClickCallbackController],
  providers: [
    CardsService,
    WalletService,
    PaymentService,
    ClickCallbackService,
    InternalPaymentProvider,
    ClickProvider,
  ],
  exports: [CardsService, WalletService, PaymentService, InternalPaymentProvider, ClickProvider],
})
export class PaymentsModule {}
