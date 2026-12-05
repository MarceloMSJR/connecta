import { Request } from 'express';

export type UserRole = 'ADMIN' | 'USER';

export interface UserAuthPayload {
  id: number;
  email: string;
  role: UserRole;
}

export interface AuthenticatedRequest extends Request {
  user?: UserAuthPayload;
}

export type ReportStatus = 'PENDING' | 'REVIEWED' | 'DISMISSED' | 'RESOLVED';
export type NotificationType = 'MATCH' | 'MESSAGE' | 'SYSTEM';

export interface SocketUserData {
  id: number;
  email: string;
  role: UserRole;
}
