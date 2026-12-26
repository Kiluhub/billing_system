import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { TenantStatusGuard } from './common/guards/tenant-status.guard';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { CustomersModule } from './customers/customers.module';
import { DatabaseModule } from './database/database.module';
import { HotspotModule } from './hotspot/hotspot.module';
import { JobsModule } from './jobs/jobs.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PackagesModule } from './packages/packages.module';
import { PortalModule } from './portal/portal.module';
import { PppoeModule } from './pppoe/pppoe.module';
import { RadiusModule } from './radius/radius.module';
import { ReportsModule } from './reports/reports.module';
import { RouterIntegrationModule } from './router-integration/router-integration.module';
import { RoutersModule } from './routers/routers.module';
import { RouterAgentModule } from './router-agent/router-agent.module';
import { SuperAdminModule } from './super-admin/super-admin.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get('THROTTLE_TTL_MS') || 60000),
          limit: Number(config.get('THROTTLE_LIMIT') || 60),
        },
      ],
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    CommonModule,
    AuditModule,
    AuthModule,
    TenantsModule,
    UsersModule,
    RouterIntegrationModule,
    PackagesModule,
    PortalModule,
    CustomersModule,
    RoutersModule,
    RouterAgentModule,
    HotspotModule,
    PppoeModule,
    RadiusModule,
    NotificationsModule,
    ReportsModule,
    SuperAdminModule,
    JobsModule,
  ],
  controllers: [AppController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantStatusGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class AppModule {}
