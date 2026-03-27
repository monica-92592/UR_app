import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../../lib/prisma.js';
import { validateBody } from '../../middleware/validate.js';
import { loginSchema } from '../../validation/schemas.js';
import { signJwt } from '../../middleware/jwtAuth.js';
import { auditAuthEvent } from '../../middleware/audit.js';

export const authRouter = Router();

authRouter.post('/login', validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as { email: string; password: string };
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user) {
    await auditAuthEvent(req, 'login_failed', { email });
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    await auditAuthEvent(req, 'login_failed', { email });
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = signJwt(user);
  await auditAuthEvent(req, 'login_ok', { userId: user.id });
  res.json({
    token,
    user: { id: user.id, email: user.email, displayName: user.displayName, role: user.role },
  });
});
