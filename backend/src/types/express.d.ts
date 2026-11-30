import { Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  username?: string;
  fullName?: string;
  employeeId?: string;
  department?: string;
  isActive?: boolean;
  mustChangePassword?: boolean;
  assignedLab?: string | null;
  allowedLabs: string[];
  permissions: string[];
}

declare global {
  namespace Express {
    interface User extends AuthUser {}
    interface Request {
      user?: AuthUser;
    }
  }
}
