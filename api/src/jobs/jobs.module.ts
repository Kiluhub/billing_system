import { Module } from '@nestjs/common';
import { RouterOperationsJob } from './router-operations.job';

@Module({
  providers: [RouterOperationsJob],
})
export class JobsModule {}
