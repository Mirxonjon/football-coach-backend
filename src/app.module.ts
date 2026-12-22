import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import {
  appConfig,
  dbConfig,
  minioConfig,
  openAIConfig,
  r2Config,
} from './common/config/app.config';
import { StorageModule } from './common/services/storage/storage.module';
import { UploadModule } from './modules/upload/upload.module';
import { APP_FILTER } from '@nestjs/core';
import { CronJobModule } from './common/cron/cron.module';
import { PrismaModule } from './modules/prisma/prisma.module';
import { AllExceptionFilter } from './common/filter/all-exceptions.filter';

import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { NotificationModule } from './modules/notification/notification.module';
import { SocketModule } from './modules/socket/socket.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { BooksModule } from './modules/books/books.module';
import { TelegramAppModule } from './modules/telegram-app/telegram-app.module';
import { ParentsModule } from './modules/parents/parents.module';
import { AgeCategoryModule } from './modules/age-category/age-category.module';
import { TrainingCategoryModule } from './modules/training-category/training-category.module';
import { LessonModule } from './modules/lesson/lesson.module';
import { DrillModule } from './modules/drill/drill.module';
import { TacticBoardModule } from './modules/tactic-board/tactic-board.module';
import { TrainingSessionModule } from './modules/training-session/training-session.module';
import { TeamModule } from './modules/team/team.module';
import { SeasonPlanModule } from './modules/season-plan/season-plan.module';
import { AccessModule } from './modules/access/access.module';
import { AcademyModule } from './modules/academy/academy.module';
import { BilimModule } from './modules/bilim/bilim.module';
import { MurabbiyContentModule } from './modules/murabbiy-content/murabbiy-content.module';
import { MurabbiySyncModule } from './modules/murabbiy-sync/murabbiy-sync.module';
import { AiChatModule } from './modules/ai-chat/ai-chat.module';
import { SubscriptionModule } from './modules/subscription/subscription.module';
import { SubscriptionPlanModule } from './modules/subscription-plan/subscription-plan.module';
import { HealthModule } from './modules/health/health.module';
import { StatsModule } from './modules/stats/stats.module';
import { MasterclassCategoryModule } from './modules/masterclass-category/masterclass-category.module';
import { MasterclassModule } from './modules/masterclass/masterclass.module';
import { AuditModule } from './modules/audit/audit.module';
import { LegalModule } from './modules/legal/legal.module';
import { BookRagModule } from './modules/book-rag/book-rag.module';
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig, dbConfig, minioConfig, openAIConfig, r2Config],
    }),
    StorageModule,
    UploadModule,
    PrismaModule,
    CronJobModule,
    AuthModule,
    UsersModule,
    NotificationModule,
    SocketModule,
    PaymentsModule,
    BooksModule,
    TelegramAppModule,
    ParentsModule,
    AgeCategoryModule,
    TrainingCategoryModule,
    LessonModule,
    DrillModule,
    TacticBoardModule,
    TrainingSessionModule,
    TeamModule,
    SeasonPlanModule,
    AccessModule,
    AcademyModule,
    BilimModule,
    MurabbiyContentModule,
    MurabbiySyncModule,
    AiChatModule,
    SubscriptionModule,
    SubscriptionPlanModule,
    HealthModule,
    StatsModule,
    MasterclassCategoryModule,
    MasterclassModule,
    LegalModule,
    AuditModule,
    BookRagModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionFilter,
    },
  ],
})
export class AppModule implements OnModuleInit {
  async onModuleInit() {}
}
