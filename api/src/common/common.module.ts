import { Module } from '@nestjs/common';
import { CryptoModule } from './crypto/crypto.module';
import { RolesGuard } from './guards/roles.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { TenantStatusGuard } from './guards/tenant-status.guard';

@Module({
  imports: [CryptoModule],
  providers: [RolesGuard, PermissionsGuard, TenantStatusGuard],
  exports: [CryptoModule, RolesGuard, PermissionsGuard, TenantStatusGuard],
})
export class CommonModule {}
