import { Module } from '@nestjs/common';
import { RouterAgentController } from './router-agent.controller';
import { RouterAgentService } from './router-agent.service';

@Module({
  controllers: [RouterAgentController],
  providers: [RouterAgentService],
})
export class RouterAgentModule {}
