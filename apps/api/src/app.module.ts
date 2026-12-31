import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import appConfig from './config/app.config';
import authConfig from './config/auth.config';
import corsConfig from './config/cors.config';
import databaseConfig from './config/database.config';
import emailConfig from './config/email.config';
import redisConfig from './config/redis.config';
import weatherConfig from './config/weather.config';
import marketConfig from './config/market.config';
import diseaseConfig from './config/disease.config';
import aiGovernanceConfig from './config/ai-governance.config';
import { PrismaModule } from './database/prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { PermissionGuard } from './modules/rbac/guards/permission.guard';
import { RbacModule } from './modules/rbac/rbac.module';
import { UsersModule } from './modules/users/users.module';
import { FarmersModule } from './modules/farmers/farmers.module';
import { FarmsModule } from './modules/farms/farms.module';
import { FieldsModule } from './modules/fields/fields.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { CropMasterModule } from './modules/crop-master/crop-master.module';
import { CropCyclesModule } from './modules/crop-cycles/crop-cycles.module';
import { CropStagesModule } from './modules/crop-stages/crop-stages.module';
import { CropActivitiesModule } from './modules/crop-activities/crop-activities.module';
import { WeatherModule } from './modules/weather/weather.module';
import { AccountingModule } from './modules/accounting/accounting.module';
import { MarketPricesModule } from './modules/market-prices/market-prices.module';
import { DiseaseDetectionsModule } from './modules/disease-detections/disease-detections.module';
import { AiGovernanceDiseaseReviewsModule } from './modules/ai-governance-disease-reviews/ai-governance-disease-reviews.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [
        appConfig,
        authConfig,
        corsConfig,
        databaseConfig,
        emailConfig,
        redisConfig,
        weatherConfig,
        marketConfig,
        diseaseConfig,
        aiGovernanceConfig,
      ],
      validate: validateEnvironment,
    }),
    PrismaModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    AuditModule,
    RbacModule,
    AuthModule,
    UsersModule,
    OrganizationsModule,
    FarmersModule,
    FarmsModule,
    FieldsModule,
    DashboardModule,
    CropMasterModule,
    CropCyclesModule,
    CropStagesModule,
    CropActivitiesModule,
    WeatherModule,
    AccountingModule,
    MarketPricesModule,
    DiseaseDetectionsModule,
    AiGovernanceDiseaseReviewsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class AppModule {}

function validateEnvironment(config: Record<string, unknown>) {
  const port = Number(config.API_PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('API_PORT must be a valid TCP port');
  }

  const smtpPort = Number(config.SMTP_PORT ?? 587);
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65_535) {
    throw new Error('SMTP_PORT must be a valid TCP port');
  }

  return { ...config, API_PORT: port, SMTP_PORT: smtpPort };
}
