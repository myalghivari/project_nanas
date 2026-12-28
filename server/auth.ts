import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { SafeUser } from '../src/types.ts';
import {
  getOrCreateQuota,
  getUserActivePlanAndSub,
  loadDb,
  saveDb,
  type StoredUser,
} from './db.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toSafeUser(user: StoredUser): SafeUser {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    companyName: user.companyName,
    phone: user.phone,
    address: user.address,
    status: user.status,
    createdAt: user.createdAt,
  };
}

export function issueSessionToken(userId: string): string {
  const db = loadDb();
  const now = Date.now();
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();
  db.sessions.push({ token: hashToken(token), userId, expiresAt });
  saveDb(db);
  return token;
}

export function revokeSessionToken(rawToken: string): void {
  const db = loadDb();
  const hashed = hashToken(rawToken);
  db.sessions = db.sessions.filter((s) => s.token !== hashed);
  saveDb(db);
}

export function buildSessionPayload(user: StoredUser, token: string) {
  const db = loadDb();
  const { subscription, plan } = getUserActivePlanAndSub(db, user.id);
  const quota = getOrCreateQuota(db, user.id);
  return {
    token,
    user: toSafeUser(user),
    subscription,
    plan,
    quota: {
      periodYm: quota.periodYm,
      shipmentsUsed: quota.shipmentsUsed,
      aiRequestsUsed: quota.aiRequestsUsed,
      limit: plan.monthlyShipmentQuota,
    },
  };
}

export interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 10 ? token : null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const rawToken = extractBearerToken(req);
  if (!rawToken) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk kembali.' });
    return;
  }
  const db = loadDb();
  const hashed = hashToken(rawToken);
  const session = db.sessions.find((s) => s.token === hashed);
  if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
    res.status(401).json({ error: 'Sesi Anda telah berakhir. Silakan masuk kembali.' });
    return;
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user || user.status !== 'active') {
    res.status(403).json({ error: 'Akun tidak aktif atau dinonaktifkan.' });
    return;
  }
  req.authUser = user;
  req.authToken = rawToken;
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Hanya administrator yang diizinkan.' });
    return;
  }
  next();
}

export function isAdminConfigured(): boolean {
  const db = loadDb();
  return db.users.some((u) => u.role === 'admin') || Boolean(process.env.ADMIN_PASSCODE?.trim());
}
