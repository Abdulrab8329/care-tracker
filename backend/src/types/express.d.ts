import { JwtUserPayload } from '../modules/auth/auth.types';
import { Patient } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      user?: JwtUserPayload;
      patient?: Patient;
      correlationId?: string;
    }
  }
}
