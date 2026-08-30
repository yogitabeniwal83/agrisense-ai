import type { Request } from 'express';
import type { AuthContext } from './auth-context.interface';

export interface AuthenticatedRequest extends Request {
  user: AuthContext;
  cookies: Record<string, string | undefined>;
}
