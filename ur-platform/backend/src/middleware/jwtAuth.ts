import type { NextFunction, Request, Response } from 'express';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { prisma } from '../lib/prisma.js';
import type { UserRole } from '@prisma/client';

export type JwtPayload = {
  sub: string;
  role: UserRole;
  email: string;
};

export function jwtAuth(roles?: UserRole[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const hdr = req.header('authorization');
    const token = hdr?.startsWith('Bearer ') ? hdr.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Bearer token required' });

    const secret = process.env.JWT_SECRET;
    if (!secret) return res.status(500).json({ error: 'JWT not configured' });

    try {
      const decoded = jwt.verify(token, secret) as JwtPayload;
      const user = await prisma.user.findUnique({ where: { id: decoded.sub } });
      if (!user) return res.status(401).json({ error: 'User not found' });
      if (roles?.length && !roles.includes(user.role)) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid token' });
    }
  };
}

export function signJwt(user: { id: string; email: string; role: UserRole }) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET missing');
  const exp = Number(process.env.JWT_EXPIRES_SECONDS);
  const options: SignOptions = Number.isFinite(exp)
    ? { expiresIn: exp }
    : { expiresIn: '8h' as SignOptions['expiresIn'] };
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role } satisfies JwtPayload,
    secret,
    options,
  );
}
