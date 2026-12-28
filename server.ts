import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import {
  buildSessionPayload,
  hashPassword,
  hashToken,
  isAdminConfigured,
  issueSessionToken,
  requireAdmin,
  requireAuth,
  revokeSessionToken,
  toSafeUser,
  verifyPassword,
  type AuthedRequest,
} from './server/auth.ts';
import {
  getOrCreateQuota,
  getUserActivePlanAndSub,
  loadDb,
  logActivity,
  saveDb,
} from './server/db.ts';
import { analyzeRouteAndFreshness } from './server/ai.ts';
import type { Distribution, PaymentRecord, Product } from './src/types.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'RantaiSegar AI' });
});

// Public metadata & pricing
app.get('/api/public/plans', (_req: Request, res: Response) => {
  const db = loadDb();
  res.json({ plans: db.plans.filter((p) => p.isActive) });
});

app.get('/api/public/settings', (_req: Request, res: Response) => {
  const db = loadDb();
  res.json({
    siteName: db.settings.siteName,
    tagline: db.settings.tagline,
    contactEmail: db.settings.contactEmail,
    contactPhone: db.settings.contactPhone,
    contactAddress: db.settings.contactAddress,
  });
});

// Auth status
app.get('/api/auth/status', (_req: Request, res: Response) => {
  const db = loadDb();
  res.json({
    adminClaimed: db.users.some((u) => u.role === 'admin'),
    adminConfigured: isAdminConfigured(),
  });
});

// One-time Admin setup when no admin exists yet
const setupAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(190),
  password: z.string().min(8).max(128),
  companyName: z.string().trim().max(150).optional().default('RantaiSegar AI Operations'),
});

app.post('/api/auth/setup-admin', (req: Request, res: Response) => {
  const db = loadDb();
  if (db.users.some((u) => u.role === 'admin')) {
    res.status(409).json({ error: 'Akun administrator sudah aktif. Silakan masuk menggunakan email admin.' });
    return;
  }
  const parsed = setupAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data tidak valid. Gunakan password minimal 8 karakter.' });
    return;
  }
  const email = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'Email sudah terdaftar.' });
    return;
  }

  const now = new Date().toISOString();
  const user = {
    id: `usr_${crypto.randomUUID()}`,
    fullName: parsed.data.fullName,
    email,
    passwordHash: hashPassword(parsed.data.password),
    role: 'admin' as const,
    companyName: parsed.data.companyName,
    phone: '',
    address: '',
    status: 'active' as const,
    resetTokenHash: null,
    resetTokenExpiresAt: null,
    createdAt: now,
  };
  db.users.push(user);

  const entPlan = db.plans.find((p) => p.slug === 'enterprise') ?? db.plans[db.plans.length - 1];
  db.subscriptions.push({
    id: `sub_${crypto.randomUUID()}`,
    userId: user.id,
    planId: entPlan.id,
    planSlug: entPlan.slug,
    planName: entPlan.name,
    status: 'active',
    startsAt: now,
    endsAt: null,
  });

  logActivity(db, user.id, user.fullName, 'ADMIN_SETUP', 'Akun administrator utama berhasil diinisialisasi.');
  saveDb(db);

  const token = issueSessionToken(user.id);
  res.status(201).json(buildSessionPayload(user, token));
});

// Customer registration
const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(190),
  password: z.string().min(8).max(128),
  companyName: z.string().trim().max(150).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Mohon lengkapi nama, email valid, dan password minimal 8 karakter.' });
    return;
  }
  const db = loadDb();
  const email = parsed.data.email.toLowerCase();
  if (db.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'Email tersebut sudah terdaftar.' });
    return;
  }
  const now = new Date().toISOString();
  const user = {
    id: `usr_${crypto.randomUUID()}`,
    fullName: parsed.data.fullName,
    email,
    passwordHash: hashPassword(parsed.data.password),
    role: 'customer' as const,
    companyName: parsed.data.companyName,
    phone: parsed.data.phone,
    address: '',
    status: 'active' as const,
    resetTokenHash: null,
    resetTokenExpiresAt: null,
    createdAt: now,
  };
  db.users.push(user);

  const freePlan = db.plans.find((p) => p.slug === 'free') ?? db.plans[0];
  db.subscriptions.push({
    id: `sub_${crypto.randomUUID()}`,
    userId: user.id,
    planId: freePlan.id,
    planSlug: freePlan.slug,
    planName: freePlan.name,
    status: 'active',
    startsAt: now,
    endsAt: null,
  });

  logActivity(db, user.id, user.fullName, 'REGISTER', `Pengguna baru terdaftar (${email}).`);
  saveDb(db);

  const token = issueSessionToken(user.id);
  res.status(201).json(buildSessionPayload(user, token));
});

// Login (supports ADMIN_PASSCODE env override if configured)
const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email dan password wajib diisi.' });
    return;
  }
  const db = loadDb();
  const email = parsed.data.email.toLowerCase();
  const user = db.users.find((u) => u.email === email);

  const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
  if (
    envAdminPass &&
    email === 'admin@rantaisegar.id' &&
    crypto.timingSafeEqual(
      crypto.createHash('sha256').update(parsed.data.password).digest(),
      crypto.createHash('sha256').update(envAdminPass).digest(),
    )
  ) {
    let adminUser = user;
    if (!adminUser) {
      const now = new Date().toISOString();
      adminUser = {
        id: `usr_admin_env`,
        fullName: 'Administrator Utama',
        email: 'admin@rantaisegar.id',
        passwordHash: hashPassword(envAdminPass),
        role: 'admin',
        companyName: 'RantaiSegar AI',
        phone: '',
        address: '',
        status: 'active',
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        createdAt: now,
      };
      db.users.push(adminUser);
      saveDb(db);
    }
    const token = issueSessionToken(adminUser.id);
    res.json(buildSessionPayload(adminUser, token));
    return;
  }

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Email atau password tidak sesuai.' });
    return;
  }
  if (user.status !== 'active') {
    res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh administrator.' });
    return;
  }

  logActivity(db, user.id, user.fullName, 'LOGIN', `Masuk ke sistem sebagai ${user.role}.`);
  saveDb(db);

  const token = issueSessionToken(user.id);
  res.json(buildSessionPayload(user, token));
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  if (req.authToken) revokeSessionToken(req.authToken);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json(buildSessionPayload(req.authUser!, req.authToken!));
});

// Forgot password (generates 15-min expiring reset token)
app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const email = z.string().trim().email().safeParse(req.body?.email);
  if (!email.success) {
    res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.email === email.data.toLowerCase());
  if (!user) {
    // Same generic response to avoid account enumeration
    res.json({
      message: 'Jika email terdaftar, kode pemulihan sementara telah dibuat (berlaku 15 menit).',
    });
    return;
  }
  const code = String(crypto.randomInt(100000, 999999));
  user.resetTokenHash = hashToken(code);
  user.resetTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  logActivity(db, user.id, user.fullName, 'RESET_REQUEST', 'Meminta kode reset password.');
  saveDb(db);

  res.json({
    message: 'Kode pemulihan sementara berhasil dibuat (berlaku 15 menit).',
    demoResetCode: code,
  });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const schema = z.object({
    email: z.string().trim().email(),
    code: z.string().trim().min(6).max(12),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Email, kode reset, dan password baru (min. 8 karakter) wajib valid.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.email === parsed.data.email.toLowerCase());
  if (
    !user ||
    !user.resetTokenHash ||
    !user.resetTokenExpiresAt ||
    new Date(user.resetTokenExpiresAt).getTime() < Date.now()
  ) {
    res.status(400).json({ error: 'Kode reset tidak valid atau sudah kedaluwarsa.' });
    return;
  }
  const providedHash = hashToken(parsed.data.code);
  const valid = crypto.timingSafeEqual(Buffer.from(providedHash), Buffer.from(user.resetTokenHash));
  if (!valid) {
    res.status(400).json({ error: 'Kode reset tidak sesuai.' });
    return;
  }
  user.passwordHash = hashPassword(parsed.data.newPassword);
  user.resetTokenHash = null;
  user.resetTokenExpiresAt = null;
  db.sessions = db.sessions.filter((s) => s.userId !== user.id);
  logActivity(db, user.id, user.fullName, 'RESET_SUCCESS', 'Password berhasil diperbarui.');
  saveDb(db);
  res.json({ message: 'Password berhasil diubah. Silakan masuk dengan password baru.' });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    fullName: z.string().trim().min(2).max(120),
    companyName: z.string().trim().max(150),
    phone: z.string().trim().max(30),
    address: z.string().trim().max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Format data profil tidak valid.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === req.authUser!.id);
  if (!user) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  user.fullName = parsed.data.fullName;
  user.companyName = parsed.data.companyName;
  user.phone = parsed.data.phone;
  user.address = parsed.data.address;
  logActivity(db, user.id, user.fullName, 'PROFILE_UPDATE', 'Profil akun diperbarui.');
  saveDb(db);
  res.json(buildSessionPayload(user, req.authToken!));
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Password baru minimal 8 karakter.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === req.authUser!.id);
  if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
    return;
  }
  user.passwordHash = hashPassword(parsed.data.newPassword);
  logActivity(db, user.id, user.fullName, 'PASSWORD_CHANGE', 'Mengubah password akun.');
  saveDb(db);
  res.json({ message: 'Password berhasil diperbarui.' });
});

// Optional customer sample dataset loader (explicitly labeled DEMO sample data)
app.post('/api/seed-sample-data', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const userId = req.authUser!.id;
  if (db.products.some((p) => p.userId === userId)) {
    res.status(409).json({ error: 'Data produk sudah tersedia pada akun Anda.' });
    return;
  }
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 36e5).toISOString();
  const p1Id = `prd_${crypto.randomUUID()}`;
  const p2Id = `prd_${crypto.randomUUID()}`;

  const sampleProducts: Product[] = [
    {
      id: p1Id,
      userId,
      name: 'Nanas Madu Subang Batch #01',
      commodityType: 'Nanas',
      variety: 'Madu Subang',
      quantity: 1200,
      unit: 'kg',
      harvestedAt: hoursAgo(8),
      ripenessLevel: 'Matang Optimal',
      physicalCondition: 'Prima',
      storageTempC: 12,
      estimatedShelfLifeHours: 72,
      notes: 'Data contoh untuk pengujian manajemen panen dan optimasi rute.',
      conditions: [
        {
          id: `cnd_${crypto.randomUUID()}`,
          recordedAt: hoursAgo(8),
          ripenessLevel: 'Setengah Matang',
          physicalCondition: 'Prima',
          storageTempC: 14,
          remainingShelfLifeHours: 78,
          remarks: 'Sortasi awal di kebun.',
        },
        {
          id: `cnd_${crypto.randomUUID()}`,
          recordedAt: hoursAgo(2),
          ripenessLevel: 'Matang Optimal',
          physicalCondition: 'Prima',
          storageTempC: 12,
          remainingShelfLifeHours: 64,
          remarks: 'Siap muat armada pendingin.',
        },
      ],
      createdAt: hoursAgo(8),
      updatedAt: hoursAgo(2),
    },
    {
      id: p2Id,
      userId,
      name: 'Nanas Queen Kediri Grade A',
      commodityType: 'Nanas',
      variety: 'Queen',
      quantity: 650,
      unit: 'kg',
      harvestedAt: hoursAgo(18),
      ripenessLevel: 'Setengah Matang',
      physicalCondition: 'Baik',
      storageTempC: 16,
      estimatedShelfLifeHours: 96,
      notes: 'Cocok untuk perjalanan antarkota jarak menengah.',
      conditions: [
        {
          id: `cnd_${crypto.randomUUID()}`,
          recordedAt: hoursAgo(18),
          ripenessLevel: 'Setengah Matang',
          physicalCondition: 'Baik',
          storageTempC: 16,
          remainingShelfLifeHours: 96,
          remarks: 'Disimpan di gudang berventilasi.',
        },
      ],
      createdAt: hoursAgo(18),
      updatedAt: hoursAgo(18),
    },
  ];

  db.products.push(...sampleProducts);
  logActivity(db, userId, req.authUser!.fullName, 'SEED_SAMPLE', 'Memuat 2 contoh data produk nanas (DEMO).');
  saveDb(db);
  res.status(201).json({ products: sampleProducts });
});

// ---------------- Products CRUD ----------------
const productSchema = z.object({
  name: z.string().trim().min(2).max(150),
  commodityType: z.string().trim().min(2).max(80).default('Nanas'),
  variety: z.string().trim().max(80).optional().default(''),
  quantity: z.number().positive(),
  unit: z.string().trim().min(1).max(30).default('kg'),
  harvestedAt: z.string().min(4),
  ripenessLevel: z.enum(['Mentah', 'Setengah Matang', 'Matang Optimal', 'Terlalu Matang']),
  physicalCondition: z.enum(['Prima', 'Baik', 'Sedikit Memar', 'Rentan Rusak']),
  storageTempC: z.number().min(-10).max(50).nullable().optional(),
  estimatedShelfLifeHours: z.number().int().min(1).max(720),
  notes: z.string().trim().max(500).optional().default(''),
});

app.get('/api/products', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const list = db.products
    .filter((p) => p.userId === req.authUser!.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ products: list });
});

app.post('/api/products', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data produk tidak valid. Periksa kembali seluruh kolom.' });
    return;
  }
  const db = loadDb();
  const now = new Date().toISOString();
  const product: Product = {
    id: `prd_${crypto.randomUUID()}`,
    userId: req.authUser!.id,
    name: parsed.data.name,
    commodityType: parsed.data.commodityType,
    variety: parsed.data.variety,
    quantity: parsed.data.quantity,
    unit: parsed.data.unit,
    harvestedAt: parsed.data.harvestedAt,
    ripenessLevel: parsed.data.ripenessLevel,
    physicalCondition: parsed.data.physicalCondition,
    storageTempC: parsed.data.storageTempC ?? null,
    estimatedShelfLifeHours: parsed.data.estimatedShelfLifeHours,
    notes: parsed.data.notes,
    conditions: [
      {
        id: `cnd_${crypto.randomUUID()}`,
        recordedAt: now,
        ripenessLevel: parsed.data.ripenessLevel,
        physicalCondition: parsed.data.physicalCondition,
        storageTempC: parsed.data.storageTempC ?? null,
        remainingShelfLifeHours: parsed.data.estimatedShelfLifeHours,
        remarks: 'Pencatatan awal produk.',
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
  db.products.unshift(product);
  logActivity(db, req.authUser!.id, req.authUser!.fullName, 'PRODUCT_CREATE', `Menambahkan produk "${product.name}".`);
  saveDb(db);
  res.status(201).json({ product });
});

app.put('/api/products/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Data produk tidak valid.' });
    return;
  }
  const db = loadDb();
  const product = db.products.find((p) => p.id === req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Produk tidak ditemukan.' });
    return;
  }
  if (product.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
    res.status(403).json({ error: 'Anda tidak memiliki akses ke produk ini.' });
    return;
  }
  const now = new Date().toISOString();
  Object.assign(product, {
    ...parsed.data,
    storageTempC: parsed.data.storageTempC ?? null,
    updatedAt: now,
  });
  product.conditions.push({
    id: `cnd_${crypto.randomUUID()}`,
    recordedAt: now,
    ripenessLevel: product.ripenessLevel,
    physicalCondition: product.physicalCondition,
    storageTempC: product.storageTempC,
    remainingShelfLifeHours: product.estimatedShelfLifeHours,
    remarks: 'Pembaruan data kondisi produk.',
  });
  logActivity(db, req.authUser!.id, req.authUser!.fullName, 'PRODUCT_UPDATE', `Memperbarui produk "${product.name}".`);
  saveDb(db);
  res.json({ product });
});

app.delete('/api/products/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const idx = db.products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Produk tidak ditemukan.' });
    return;
  }
  const product = db.products[idx];
  if (product.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
    res.status(403).json({ error: 'Anda tidak memiliki akses ke produk ini.' });
    return;
  }
  db.products.splice(idx, 1);
  logActivity(db, req.authUser!.id, req.authUser!.fullName, 'PRODUCT_DELETE', `Menghapus produk "${product.name}".`);
  saveDb(db);
  res.json({ ok: true });
});

// ---------------- Distributions & AI Route Optimization ----------------
const geoPointSchema = z.object({
  address: z.string().trim().min(2).max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const optimizeSchema = z.object({
  productId: z.string().nullable().optional(),
  productName: z.string().trim().min(2).max(150),
  commodityType: z.string().trim().min(2).max(80).default('Nanas'),
  quantity: z.number().positive(),
  unit: z.string().trim().min(1).max(30).default('kg'),
  harvestedAt: z.string().min(4),
  ripenessLevel: z.enum(['Mentah', 'Setengah Matang', 'Matang Optimal', 'Terlalu Matang']),
  physicalCondition: z.enum(['Prima', 'Baik', 'Sedikit Memar', 'Rentan Rusak']),
  storageTempC: z.number().min(-10).max(50).nullable().optional(),
  estimatedShelfLifeHours: z.number().int().min(1).max(720),
  origin: geoPointSchema,
  destination: geoPointSchema,
  waypoints: z.array(geoPointSchema).max(6).default([]),
  departureAt: z.string().min(4),
  deadlineAt: z.string().nullable().optional(),
  candidates: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(180),
        distanceKm: z.number().positive(),
        durationMinutes: z.number().int().positive(),
        encodedPolyline: z.string().optional(),
        summaryNotes: z.string().max(200).optional(),
      }),
    )
    .min(1)
    .max(5),
});

app.post('/api/optimize-route', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = optimizeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Input optimasi rute tidak valid. Pastikan lokasi asal, tujuan, dan kandidat rute tersedia.' });
    return;
  }

  const db = loadDb();
  const user = req.authUser!;
  const { plan } = getUserActivePlanAndSub(db, user.id);
  const quota = getOrCreateQuota(db, user.id);

  // Backend enforcement: Monthly shipment quota
  if (plan.monthlyShipmentQuota !== null && quota.shipmentsUsed >= plan.monthlyShipmentQuota) {
    res.status(403).json({
      error: `Kuota pengiriman bulan ini untuk paket ${plan.name} (${plan.monthlyShipmentQuota} pengiriman) telah tercapai. Tingkatkan paket untuk melanjutkan.`,
      code: 'QUOTA_EXCEEDED',
    });
    return;
  }

  // Backend enforcement: Multi-stop optimization requires Business Premium / Enterprise
  if (parsed.data.waypoints.length > 0 && !plan.allowsMultiStop) {
    res.status(403).json({
      error: `Optimasi banyak tujuan sekaligus hanya tersedia untuk paket Business Premium dan Enterprise.`,
      code: 'FEATURE_LOCKED',
    });
    return;
  }

  try {
    const aiResult = await analyzeRouteAndFreshness({
      productName: parsed.data.productName,
      commodityType: parsed.data.commodityType,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
      harvestedAt: parsed.data.harvestedAt,
      ripenessLevel: parsed.data.ripenessLevel,
      physicalCondition: parsed.data.physicalCondition,
      storageTempC: parsed.data.storageTempC ?? null,
      estimatedShelfLifeHours: parsed.data.estimatedShelfLifeHours,
      originAddress: parsed.data.origin.address,
      destinationAddress: parsed.data.destination.address,
      waypoints: parsed.data.waypoints.map((w) => w.address),
      departureAt: parsed.data.departureAt,
      deadlineAt: parsed.data.deadlineAt ?? null,
      candidates: parsed.data.candidates,
      freshnessBufferHours: db.settings.freshnessBufferHours,
      highRiskThresholdHours: db.settings.highRiskThresholdHours,
      isAdvancedAi: plan.allowsAdvancedAi,
    });

    const chosen = parsed.data.candidates[aiResult.selectedRouteIndex] ?? parsed.data.candidates[0];
    const now = new Date().toISOString();
    const shipmentCode = `RS-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${crypto.randomInt(1000, 9999)}`;

    const distribution: Distribution = {
      id: `dst_${crypto.randomUUID()}`,
      shipmentCode,
      userId: user.id,
      productId: parsed.data.productId ?? null,
      productName: parsed.data.productName,
      commodityType: parsed.data.commodityType,
      quantity: parsed.data.quantity,
      unit: parsed.data.unit,
      harvestedAt: parsed.data.harvestedAt,
      ripenessLevel: parsed.data.ripenessLevel,
      physicalCondition: parsed.data.physicalCondition,
      storageTempC: parsed.data.storageTempC ?? null,
      estimatedShelfLifeHours: parsed.data.estimatedShelfLifeHours,
      origin: parsed.data.origin,
      destination: parsed.data.destination,
      waypoints: parsed.data.waypoints,
      departureAt: parsed.data.departureAt,
      deadlineAt: parsed.data.deadlineAt ?? null,
      status: aiResult.qualityRiskLevel === 'Tinggi' ? 'Berisiko' : 'Direncanakan',
      recommendation: {
        selectedRouteIndex: aiResult.selectedRouteIndex,
        recommendedRouteLabel: chosen.label,
        distanceKm: chosen.distanceKm,
        estimatedDurationMinutes: chosen.durationMinutes,
        remainingFreshnessHours: aiResult.remainingFreshnessHours,
        deliveryPriority: aiResult.deliveryPriority,
        qualityRiskLevel: aiResult.qualityRiskLevel,
        ripenessAssessment: aiResult.ripenessAssessment,
        recommendedActions: aiResult.recommendedActions,
        aiReasoning: aiResult.reasoning,
        analysisSource: aiResult.analysisSource,
        encodedPolyline: chosen.encodedPolyline,
        createdAt: now,
      },
      createdAt: now,
      updatedAt: now,
    };

    db.distributions.unshift(distribution);
    quota.shipmentsUsed += 1;
    quota.aiRequestsUsed += 1;
    logActivity(
      db,
      user.id,
      user.fullName,
      'ROUTE_OPTIMIZE',
      `Mengoptimalkan rute ${shipmentCode} (${chosen.distanceKm.toFixed(1)} km, risiko ${aiResult.qualityRiskLevel}).`,
    );
    saveDb(db);

    res.status(201).json({
      distribution,
      quota: {
        periodYm: quota.periodYm,
        shipmentsUsed: quota.shipmentsUsed,
        aiRequestsUsed: quota.aiRequestsUsed,
        limit: plan.monthlyShipmentQuota,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gagal menjalankan analisis optimasi AI.';
    res.status(502).json({ error: message });
  }
});

app.get('/api/distributions', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const user = req.authUser!;
  const { plan } = getUserActivePlanAndSub(db, user.id);
  const cutoffMs = Date.now() - plan.historyRetentionDays * 24 * 60 * 60 * 1000;

  const list = db.distributions
    .filter((d) => d.userId === user.id)
    .filter((d) => new Date(d.createdAt).getTime() >= cutoffMs)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  res.json({
    distributions: list,
    retentionDays: plan.historyRetentionDays,
    allowsExport: plan.allowsExport,
  });
});

app.patch('/api/distributions/:id/status', requireAuth, (req: AuthedRequest, res: Response) => {
  const statusSchema = z.object({
    status: z.enum(['Direncanakan', 'Dalam Perjalanan', 'Terkirim', 'Berisiko', 'Dibatalkan']),
  });
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status pengiriman tidak valid.' });
    return;
  }
  const db = loadDb();
  const dist = db.distributions.find((d) => d.id === req.params.id);
  if (!dist) {
    res.status(404).json({ error: 'Data pengiriman tidak ditemukan.' });
    return;
  }
  if (dist.userId !== req.authUser!.id && req.authUser!.role !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak.' });
    return;
  }
  dist.status = parsed.data.status;
  dist.updatedAt = new Date().toISOString();
  logActivity(
    db,
    req.authUser!.id,
    req.authUser!.fullName,
    'DISTRIBUTION_STATUS',
    `Status ${dist.shipmentCode} diubah ke ${dist.status}.`,
  );
  saveDb(db);
  res.json({ distribution: dist });
});

// ---------------- Customer Dashboard & Analytics ----------------
app.get('/api/dashboard/customer', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const userId = req.authUser!.id;
  const { subscription, plan } = getUserActivePlanAndSub(db, userId);
  const quota = getOrCreateQuota(db, userId);

  const myDists = db.distributions.filter((d) => d.userId === userId);
  const myProducts = db.products.filter((p) => p.userId === userId);
  const delivered = myDists.filter((d) => d.status === 'Terkirim').length;
  const totalQty = myProducts.reduce((acc, p) => acc + p.quantity, 0);
  const avgDuration =
    myDists.length > 0
      ? Math.round(
          myDists.reduce((acc, d) => acc + d.recommendation.estimatedDurationMinutes, 0) / myDists.length,
        )
      : 0;
  const avgFreshness =
    myDists.length > 0
      ? Number(
          (
            myDists.reduce((acc, d) => acc + d.recommendation.remainingFreshnessHours, 0) / myDists.length
          ).toFixed(1),
        )
      : 0;

  // Group distributions by date for activity chart
  const byDay: Record<string, { date: string; shipments: number; avgFreshness: number; totalDistKm: number; _fSum: number }> = {};
  for (const d of myDists) {
    const day = d.createdAt.slice(0, 10);
    if (!byDay[day]) {
      byDay[day] = { date: day, shipments: 0, avgFreshness: 0, totalDistKm: 0, _fSum: 0 };
    }
    byDay[day].shipments += 1;
    byDay[day].totalDistKm = Number((byDay[day].totalDistKm + d.recommendation.distanceKm).toFixed(1));
    byDay[day]._fSum += d.recommendation.remainingFreshnessHours;
    byDay[day].avgFreshness = Number((byDay[day]._fSum / byDay[day].shipments).toFixed(1));
  }
  const chartData = Object.values(byDay)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map(({ _fSum: _, ...rest }) => rest);

  res.json({
    stats: {
      totalShipments: myDists.length,
      totalProductsCount: myProducts.length,
      totalProductQty: totalQty,
      deliveredCount: delivered,
      atRiskCount: myDists.filter((d) => d.status === 'Berisiko' || d.recommendation.qualityRiskLevel === 'Tinggi').length,
      avgDurationMinutes: avgDuration,
      avgRemainingFreshnessHours: avgFreshness,
    },
    subscription,
    plan,
    quota: {
      periodYm: quota.periodYm,
      shipmentsUsed: quota.shipmentsUsed,
      aiRequestsUsed: quota.aiRequestsUsed,
      limit: plan.monthlyShipmentQuota,
    },
    chartData,
    recentDistributions: myDists.slice(0, 5),
    myPayments: db.payments.filter((p) => p.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  });
});

// ---------------- Subscription Upgrade Request (Manual Verification) ----------------
app.post('/api/subscription/request-upgrade', requireAuth, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    planId: z.number().int().positive(),
    paymentMethod: z.string().trim().min(2).max(60).default('Transfer Bank Manual'),
    referenceNote: z.string().trim().max(240).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Permintaan upgrade paket tidak valid.' });
    return;
  }
  const db = loadDb();
  const plan = db.plans.find((p) => p.id === parsed.data.planId && p.isActive);
  if (!plan || plan.priceMonthly <= 0) {
    res.status(400).json({ error: 'Paket berbayar tidak ditemukan.' });
    return;
  }
  const payment: PaymentRecord = {
    id: `pay_${crypto.randomUUID()}`,
    userId: req.authUser!.id,
    userName: req.authUser!.fullName,
    userEmail: req.authUser!.email,
    planId: plan.id,
    planName: plan.name,
    invoiceCode: `INV-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`,
    amount: plan.priceMonthly,
    paymentMethod: parsed.data.paymentMethod,
    referenceNote: parsed.data.referenceNote,
    status: 'pending',
    verifiedBy: null,
    verifiedAt: null,
    createdAt: new Date().toISOString(),
  };
  db.payments.unshift(payment);
  logActivity(
    db,
    req.authUser!.id,
    req.authUser!.fullName,
    'UPGRADE_REQUEST',
    `Mengajukan upgrade ke ${plan.name} (${payment.invoiceCode}).`,
  );
  saveDb(db);
  res.status(201).json({ payment });
});

// ---------------- Admin Endpoints ----------------
app.get('/api/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const totalUsers = db.users.length;
  const activeUsers = db.users.filter((u) => u.status === 'active').length;
  const premiumUsers = db.subscriptions.filter(
    (s) => s.status === 'active' && s.planSlug !== 'free',
  ).length;
  const totalRevenue = db.payments
    .filter((p) => p.status === 'verified')
    .reduce((acc, p) => acc + p.amount, 0);

  const planDistribution = db.plans.map((p) => ({
    name: p.name,
    count: db.subscriptions.filter((s) => s.status === 'active' && s.planId === p.id).length,
  }));

  res.json({
    stats: {
      totalUsers,
      activeUsers,
      premiumUsers,
      totalTransactions: db.payments.length,
      pendingPayments: db.payments.filter((p) => p.status === 'pending').length,
      totalDistributions: db.distributions.length,
      totalProducts: db.products.length,
      totalRevenue,
    },
    planDistribution,
    recentLogs: db.activityLogs.slice(0, 12),
    recentDistributions: db.distributions.slice(0, 6).map((d) => ({
      ...d,
      ownerName: db.users.find((u) => u.id === d.userId)?.fullName ?? 'Pengguna',
    })),
  });
});

app.get('/api/admin/users', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const users = db.users.map((u) => {
    const { subscription, plan } = getUserActivePlanAndSub(db, u.id);
    const quota = getOrCreateQuota(db, u.id);
    return {
      ...toSafeUser(u),
      planId: plan.id,
      planName: plan.name,
      subscriptionStatus: subscription.status,
      shipmentsUsed: quota.shipmentsUsed,
      monthlyQuota: plan.monthlyShipmentQuota,
    };
  });
  res.json({ users });
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    status: z.enum(['active', 'suspended']).optional(),
    planId: z.number().int().positive().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Perubahan pengguna tidak valid.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === req.params.id);
  if (!user) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  if (parsed.data.status) {
    user.status = parsed.data.status;
  }
  if (parsed.data.planId) {
    const plan = db.plans.find((p) => p.id === parsed.data.planId);
    if (!plan) {
      res.status(404).json({ error: 'Paket tidak ditemukan.' });
      return;
    }
    db.subscriptions.forEach((s) => {
      if (s.userId === user.id && s.status === 'active') s.status = 'cancelled';
    });
    const now = new Date();
    db.subscriptions.push({
      id: `sub_${crypto.randomUUID()}`,
      userId: user.id,
      planId: plan.id,
      planSlug: plan.slug,
      planName: plan.name,
      status: 'active',
      startsAt: now.toISOString(),
      endsAt: plan.slug === 'free' ? null : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });
  }
  logActivity(db, req.authUser!.id, req.authUser!.fullName, 'ADMIN_USER_UPDATE', `Memperbarui akun ${user.email}.`);
  saveDb(db);
  res.json({ ok: true });
});

app.get('/api/admin/products', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const products = db.products.map((p) => ({
    ...p,
    ownerName: db.users.find((u) => u.id === p.userId)?.fullName ?? 'Pengguna',
  }));
  res.json({ products });
});

app.get('/api/admin/distributions', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const distributions = db.distributions.map((d) => ({
    ...d,
    ownerName: db.users.find((u) => u.id === d.userId)?.fullName ?? 'Pengguna',
  }));
  res.json({ distributions });
});

app.get('/api/admin/plans', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const db = loadDb();
  res.json({ plans: db.plans });
});

const planUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300),
  priceMonthly: z.number().min(0),
  monthlyShipmentQuota: z.number().int().positive().nullable(),
  historyRetentionDays: z.number().int().min(1).max(3650),
  allowsMultiStop: z.boolean(),
  allowsAdvancedAi: z.boolean(),
  allowsExport: z.boolean(),
  allowsMultiUser: z.boolean(),
  allowsApiAccess: z.boolean(),
  isActive: z.boolean(),
});

app.put('/api/admin/plans/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const parsed = planUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Konfigurasi paket tidak valid.' });
    return;
  }
  const db = loadDb();
  const plan = db.plans.find((p) => p.id === Number(req.params.id));
  if (!plan) {
    res.status(404).json({ error: 'Paket tidak ditemukan.' });
    return;
  }
  Object.assign(plan, parsed.data);
  logActivity(db, req.authUser!.id, req.authUser!.fullName, 'ADMIN_PLAN_UPDATE', `Mengubah paket ${plan.name}.`);
  saveDb(db);
  res.json({ plan });
});

app.get('/api/admin/payments', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const db = loadDb();
  const payments = db.payments.map((p) => {
    const u = db.users.find((x) => x.id === p.userId);
    return { ...p, userName: u?.fullName ?? p.userName ?? 'Pengguna', userEmail: u?.email ?? p.userEmail ?? '' };
  });
  res.json({ payments });
});

app.patch('/api/admin/payments/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const schema = z.object({ status: z.enum(['pending', 'verified', 'rejected']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status pembayaran tidak valid.' });
    return;
  }
  const db = loadDb();
  const payment = db.payments.find((p) => p.id === req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    return;
  }
  payment.status = parsed.data.status;
  if (parsed.data.status === 'verified') {
    payment.verifiedBy = req.authUser!.fullName;
    payment.verifiedAt = new Date().toISOString();
    const plan = db.plans.find((pl) => pl.id === payment.planId);
    if (plan) {
      db.subscriptions.forEach((s) => {
        if (s.userId === payment.userId && s.status === 'active') s.status = 'cancelled';
      });
      const now = new Date();
      db.subscriptions.push({
        id: `sub_${crypto.randomUUID()}`,
        userId: payment.userId,
        planId: plan.id,
        planSlug: plan.slug,
        planName: plan.name,
        status: 'active',
        startsAt: now.toISOString(),
        endsAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
    }
  }
  logActivity(
    db,
    req.authUser!.id,
    req.authUser!.fullName,
    'ADMIN_PAYMENT_VERIFY',
    `Invoice ${payment.invoiceCode} diubah ke status ${payment.status}.`,
  );
  saveDb(db);
  res.json({ payment });
});

app.get('/api/admin/settings', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
  const db = loadDb();
  res.json({
    settings: db.settings,
    integrations: {
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      mapsConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
    },
  });
});

app.put('/api/admin/settings', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
  const schema = z.object({
    siteName: z.string().trim().min(2).max(100),
    tagline: z.string().trim().max(150),
    freshnessBufferHours: z.number().int().min(1).max(72),
    highRiskThresholdHours: z.number().int().min(1).max(72),
    contactEmail: z.string().trim().email(),
    contactPhone: z.string().trim().max(40),
    contactAddress: z.string().trim().max(250),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Pengaturan sistem tidak valid.' });
    return;
  }
  const db = loadDb();
  db.settings = { ...db.settings, ...parsed.data };
  logActivity(db, req.authUser!.id, req.authUser!.fullName, 'ADMIN_SETTINGS', 'Pengaturan website dan parameter kesegaran diperbarui.');
  saveDb(db);
  res.json({ settings: db.settings });
});

// Start Vite dev middleware or static dist serving
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RantaiSegar AI server listening on http://localhost:${PORT}`);
  });
}

void startServer();
