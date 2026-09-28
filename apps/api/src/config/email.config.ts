import { registerAs } from '@nestjs/config';

export default registerAs('email', () => {
  const port = Number(process.env.SMTP_PORT ?? 587);
  return {
    host: process.env.SMTP_HOST?.trim() || null,
    port,
    secure: port === 465,
    user: process.env.SMTP_USER?.trim() || null,
    password: process.env.SMTP_PASSWORD || null,
    from: process.env.SMTP_FROM?.trim() || null,
    frontendUrl: process.env.FRONTEND_URL?.trim() || 'http://localhost:3000',
  };
});
