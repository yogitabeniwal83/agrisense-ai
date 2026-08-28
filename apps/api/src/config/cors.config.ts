import { registerAs } from '@nestjs/config';

const developmentOrigins = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:3002',
];

export default registerAs('cors', () => ({
  origins:
    process.env.CORS_ORIGINS?.split(',').map((origin) => origin.trim()) ?? developmentOrigins,
}));
