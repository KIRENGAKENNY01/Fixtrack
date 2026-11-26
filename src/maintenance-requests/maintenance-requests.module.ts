import { Module } from '@nestjs/common';
import { MaintenanceRequestsController } from './maintenance-requests.controller.js';

@Module({
  controllers: [MaintenanceRequestsController]
})
export class MaintenanceRequestsModule {}
