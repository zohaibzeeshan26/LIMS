import { Request, Response, NextFunction } from 'express';
import { usersService, ActorContext } from '../services/users.service';

export class UsersController {
  private getActor(req: Request): ActorContext | undefined {
    const u = req.user as any;
    if (!u) return undefined;
    return {
      id: u.id,
      role: u.role,
      fullName: u.fullName,
      employeeId: u.employeeId,
    };
  }

  getPermissionsCatalog(_req: Request, res: Response) {
    res.json(usersService.getPermissionsCatalog());
  }

  async getAccessAudits(req: Request, res: Response, next: NextFunction) {
    try {
      const targetUserId = req.query.userId as string | undefined;
      const result = await usersService.getAccessAudits(targetUserId);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async findAll(req: Request, res: Response, next: NextFunction) {
    try {
      const userRole = (req.user as any)?.role;
      const result = await usersService.findAll(userRole);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async findOne(req: Request, res: Response, next: NextFunction) {
    try {
      const userRole = (req.user as any)?.role;
      const result = await usersService.findOne(req.params.id as string, userRole);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await usersService.create(req.body, this.getActor(req));
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await usersService.update(req.params.id as string, req.body, this.getActor(req));
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async updateRole(req: Request, res: Response, next: NextFunction) {
    try {
      const { role, permissions } = req.body;
      if (!role) {
        res.status(400).json({ message: 'Role is required' });
        return;
      }
      const result = await usersService.updateRole(
        req.params.id as string,
        role,
        this.getActor(req),
        permissions
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async updateRolePermissions(req: Request, res: Response, next: NextFunction) {
    try {
      const roleParam = String(req.params.role || '').toUpperCase();
      const { permissions } = req.body;
      if (!Array.isArray(permissions)) {
        res.status(400).json({ message: 'permissions array is required' });
        return;
      }
      const result = await usersService.updateRolePermissions(
        roleParam as any,
        permissions,
        this.getActor(req)
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      const permanent = req.query.permanent === 'true' || req.body?.permanent === true;
      const result = await usersService.delete(req.params.id as string, this.getActor(req), permanent);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}

export const usersController = new UsersController();
