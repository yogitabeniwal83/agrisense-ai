import { Injectable } from '@nestjs/common';

export interface HealthStatus {
  status: 'ok';
  service: 'agrisense-api';
  runtime: 'nodejs';
}

@Injectable()
export class HealthService {
  getStatus(): HealthStatus {
    return {
      status: 'ok',
      service: 'agrisense-api',
      runtime: 'nodejs',
    };
  }
}
