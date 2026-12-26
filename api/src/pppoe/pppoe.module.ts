import { Module } from '@nestjs/common';
import { PppoeController } from './pppoe.controller';
import { PppoeService } from './pppoe.service';

@Module({
  controllers: [PppoeController],
  providers: [PppoeService],
  exports: [PppoeService],
})
export class PppoeModule {}
