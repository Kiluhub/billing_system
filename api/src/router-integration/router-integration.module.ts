import { Global, Module } from '@nestjs/common';
import { RouterOsV6ApiAdapter } from './adapters/routeros-v6-api.adapter';
import { RouterOsV7RestAdapter } from './adapters/routeros-v7-rest.adapter';
import { RouterConnectionService } from './services/router-connection.service';
import { RouterOperationsService } from './services/router-operations.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Global()
@Module({
  controllers: [SessionsController],
  providers: [
    RouterOsV7RestAdapter,
    RouterOsV6ApiAdapter,
    RouterConnectionService,
    RouterOperationsService,
    SessionsService,
  ],
  exports: [
    RouterOsV7RestAdapter,
    RouterOsV6ApiAdapter,
    RouterConnectionService,
    RouterOperationsService,
    SessionsService,
  ],
})
export class RouterIntegrationModule {}
