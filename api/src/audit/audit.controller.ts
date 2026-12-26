import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { AuditService } from './audit.service';
import { QueryAuditDto } from './dto/query-audit.dto';

@Controller('audit')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Permissions('AUDIT_READ')
  async findAll(@CurrentUser() user: AuthUser, @Query() query: QueryAuditDto) {
    const isPlatformAdmin = user.isPlatformRole && user.permissions.includes('PLATFORM_ADMIN');
    return this.auditService.findAll(user.tenantId, isPlatformAdmin, query);
  }
}
