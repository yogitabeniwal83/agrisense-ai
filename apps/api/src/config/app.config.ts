import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  environment: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.API_PORT ?? 4100),
  aiServiceUrl: process.env.AI_SERVICE_URL ?? 'http://localhost:8000',
}));
