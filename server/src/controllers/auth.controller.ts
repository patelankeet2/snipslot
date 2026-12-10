import type { Request, Response } from 'express';
import { accountService, authService } from '../container';
import { SESSION_COOKIE, sessionCookieOptions } from '../config/cookies';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';
import { readToken } from '../middleware/auth';
import { verifySessionToken } from '../utils/jwt';

export async function googleLogin(req: Request, res: Response) {
  const { user, token } = await authService.loginWithGoogle(req.body.credential);

  res.cookie(SESSION_COOKIE, token, sessionCookieOptions);
  logger.info('User signed in', { userId: user.id, role: user.role });

  // the token itself stays in the cookie, only the profile goes in the body
  res.json({ user });
}

// Used by the app on start up. Not being signed in is a normal answer here,
// so it returns { user: null } with 200 instead of a 401.
export async function session(req: Request, res: Response) {
  const token = readToken(req);
  if (!token) return res.json({ user: null });

  // expired or invalid cookie: clear it so the browser stops sending it
  const signedOut = () => {
    const { maxAge: _maxAge, ...clearOptions } = sessionCookieOptions;
    res.clearCookie(SESSION_COOKIE, clearOptions);
    return res.json({ user: null });
  };

  let userId: string;
  try {
    userId = verifySessionToken(token).sub;
  } catch {
    return signedOut();
  }

  try {
    return res.json({ user: await authService.getUser(userId) });
  } catch (err) {
    // the account is gone; anything else (eg the database is down) is not a sign out
    if (err instanceof AppError && err.statusCode === 401) return signedOut();
    throw err;
  }
}

export async function me(req: Request, res: Response) {
  const user = await authService.getUser(req.user!.id);
  res.json({ user });
}

export async function updateMe(req: Request, res: Response) {
  const user = await authService.updateProfile(req.user!.id, req.body);
  res.json({ user });
}

export function logout(_req: Request, res: Response) {
  const { maxAge: _maxAge, ...clearOptions } = sessionCookieOptions;
  res.clearCookie(SESSION_COOKIE, clearOptions);
  res.status(204).end();
}

// a copy of everything held about the person, as a file to keep
export async function exportMe(req: Request, res: Response) {
  const data = await accountService.export(req.user!.id);
  const day = new Date().toISOString().slice(0, 10);
  res.attachment(`snipslot-my-data-${day}.json`);
  res.json(data);
}

// the account goes for good, and so does the session
export async function deleteMe(req: Request, res: Response) {
  await accountService.remove(req.user!.id);
  logout(req, res);
}
