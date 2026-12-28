import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityLog,
  AppSettings,
  Distribution,
  PaymentRecord,
  Product,
  Subscription,
  SubscriptionPlan,
  UserRole,
  UserStatus,
} from '../src/types.ts';

export interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  companyName: string;
  phone: string;
  address: string;
  status: UserStatus;
  resetTokenHash: string | null;
  resetTokenExpiresAt: string | null;
  createdAt: string;
}

export interface StoredSession {
  token: string;
  userId: string;
  expiresAt: string;
}

export interface StoredQuota {
  userId: string;
  periodYm: string;
  shipmentsUsed: number;
  aiRequestsUsed: number;
}

export interface DatabaseSchema {
  plans: SubscriptionPlan[];
  users: StoredUser[];
  sessions: StoredSession[];
  subscriptions: Subscription[];
  payments: PaymentRecord[];
  quotas: StoredQuota[];
  products: Product[];
  distributions: Distribution[];
  activityLogs: ActivityLog[];
  settings: AppSettings;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'store.json');

function ensureSafePath(target: string): void {
  if (!target.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path.');
  }
}

export function getCurrentPeriodYm(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function createInitialData(): DatabaseSchema {
  return {
    plans: [
      {
        id: 1,
        slug: 'free',
        name: 'Free',
        description: 'Untuk petani dan pemasok pemula yang memulai optimasi rute dasar.',
        priceMonthly: 0,
        monthlyShipmentQuota: 5,
        historyRetentionDays: 7,
        allowsMultiStop: false,
        allowsAdvancedAi: false,
        allowsExport: false,
        allowsMultiUser: false,
        allowsApiAccess: false,
        isActive: true,
      },
      {
        id: 2,
        slug: 'business',
        name: 'Business Premium',
        description: 'Untuk distributor aktif yang membutuhkan multi-tujuan, prediksi kesegaran AI, dan ekspor laporan.',
        priceMonthly: 199000,
        monthlyShipmentQuota: 50,
        historyRetentionDays: 90,
        allowsMultiStop: true,
        allowsAdvancedAi: true,
        allowsExport: true,
        allowsMultiUser: false,
        allowsApiAccess: false,
        isActive: true,
      },
      {
        id: 3,
        slug: 'enterprise',
        name: 'Enterprise',
        description: 'Untuk jaringan agroindustri multi-gudang dengan integrasi sistem dan kuota tanpa batas.',
        priceMonthly: 499000,
        monthlyShipmentQuota: null,
        historyRetentionDays: 365,
        allowsMultiStop: true,
        allowsAdvancedAi: true,
        allowsExport: true,
        allowsMultiUser: true,
        allowsApiAccess: true,
        isActive: true,
      },
    ],
    users: [],
    sessions: [],
    subscriptions: [],
    payments: [],
    quotas: [],
    products: [],
    distributions: [],
    activityLogs: [],
    settings: {
      siteName: 'RantaiSegar AI',
      tagline: 'Smart Route, Fresh Produce',
      freshnessBufferHours: 6,
      highRiskThresholdHours: 12,
      contactEmail: 'halo@rantaisegar.id',
      contactPhone: '+62 812-3456-7890',
      contactAddress: 'Jl. Agribisnis Nusantara No. 18, Subang, Jawa Barat',
      defaultAiModel: 'gemini-helium',
    },
  };
}

let cachedDb: DatabaseSchema | null = null;

export function loadDb(): DatabaseSchema {
  if (cachedDb) {
    return cachedDb;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  ensureSafePath(DB_FILE);
  if (!fs.existsSync(DB_FILE)) {
    cachedDb = createInitialData();
    saveDb(cachedDb);
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    const defaults = createInitialData();
    cachedDb = {
      plans: Array.isArray(parsed.plans) && parsed.plans.length > 0 ? parsed.plans : defaults.plans,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      quotas: Array.isArray(parsed.quotas) ? parsed.quotas : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      distributions: Array.isArray(parsed.distributions) ? parsed.distributions : [],
      activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
      settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
    };
    return cachedDb;
  } catch {
    cachedDb = createInitialData();
    saveDb(cachedDb);
    return cachedDb;
  }
}

export function saveDb(db: DatabaseSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  ensureSafePath(DB_FILE);
  const tmpFile = path.resolve(DATA_DIR, `store.${process.pid}.tmp`);
  ensureSafePath(tmpFile);
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
}

export function logActivity(
  db: DatabaseSchema,
  userId: string | null,
  userName: string,
  action: string,
  details: string,
): void {
  db.activityLogs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId,
    userName,
    action,
    details,
    createdAt: new Date().toISOString(),
  });
  if (db.activityLogs.length > 500) {
    db.activityLogs = db.activityLogs.slice(0, 500);
  }
}

export function getOrCreateQuota(db: DatabaseSchema, userId: string): StoredQuota {
  const periodYm = getCurrentPeriodYm();
  let quota = db.quotas.find((q) => q.userId === userId && q.periodYm === periodYm);
  if (!quota) {
    quota = { userId, periodYm, shipmentsUsed: 0, aiRequestsUsed: 0 };
    db.quotas.push(quota);
  }
  return quota;
}

export function getUserActivePlanAndSub(
  db: DatabaseSchema,
  userId: string,
): { subscription: Subscription; plan: SubscriptionPlan } {
  let sub = db.subscriptions.find((s) => s.userId === userId && s.status === 'active');
  if (sub?.endsAt && new Date(sub.endsAt).getTime() < Date.now()) {
    sub.status = 'expired';
    sub = undefined;
  }
  const freePlan = db.plans.find((p) => p.slug === 'free') ?? db.plans[0];
  if (!sub) {
    sub = {
      id: `sub_${userId}_free`,
      userId,
      planId: freePlan.id,
      planSlug: freePlan.slug,
      planName: freePlan.name,
      status: 'active',
      startsAt: new Date().toISOString(),
      endsAt: null,
    };
    db.subscriptions.push(sub);
  }
  const plan = db.plans.find((p) => p.id === sub!.planId) ?? freePlan;
  return { subscription: sub, plan };
}
