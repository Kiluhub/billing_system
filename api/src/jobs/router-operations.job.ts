import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { RouterOperationsService } from '../router-integration/services/router-operations.service';

@Injectable()
export class RouterOperationsJob {
  private readonly logger = new Logger(RouterOperationsJob.name);
  private running = false;

  constructor(private readonly operationsService: RouterOperationsService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handlePendingOperations() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.operationsService.processPendingOperations(20);
      if (result.processed > 0) {
        this.logger.log(`Processed ${result.processed} queued router operation(s)`);
      }
    } catch (error) {
      this.logger.error(`RouterOperationsJob error: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
