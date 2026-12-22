CREATE INDEX "Subscription_userId_isActive_endDate_idx" ON "Subscription"("userId", "isActive", "endDate");
CREATE INDEX "Notification_userId_id_idx" ON "Notification"("userId", "id");
CREATE INDEX "WalletTransaction_userId_createdAt_idx" ON "WalletTransaction"("userId", "createdAt");
CREATE INDEX "TrainingSession_userId_scheduledDate_idx" ON "TrainingSession"("userId", "scheduledDate");
