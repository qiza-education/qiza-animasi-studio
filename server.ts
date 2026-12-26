/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - SECURE BACKEND PROXY, SSO & POSTGRESQL
 * File: server.ts
 */

import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import { Readable } from 'stream';
import type { ReadableStream as NodeWebReadableStream } from 'stream/web';
import { fileURLToPath } from 'url';
import { Pool } from 'pg';
import { CREDIT_COSTS } from './src/config/credits';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = parseInt(process.env.PORT || '3000', 10);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const QIZA_PORTAL_URL = (process.env.QIZA_PORTAL_URL || 'https://qiza.my.id').replace(/\/+$/, '');
const KEEPS_API_URL = (process.env.KEEPS_API_URL || 'http://127.0.0.1:38080').replace(/\/+$/, '');
const KEEPS_API_KEY = (process.env.KEEPS_API_KEY || '').trim();
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  (IS_PRODUCTION
    ? crypto.randomBytes(32).toString('hex')
    : 'dev-qiza-animasi-local-hmac-secret');
if (IS_PRODUCTION && process.env.DEV_BYPASS_SSO === 'true') {
  console.error(
    '[SECURITY] DEV_BYPASS_SSO=true terdeteksi pada NODE_ENV=production. Bypass diblokir keras!'
  );
}
const DEV_BYPASS_SSO = !IS_PRODUCTION && process.env.DEV_BYPASS_SSO === 'true';

const SESSION_COOKIE_NAME = 'qiza_animasi_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam
const APP_SLUG = 'animasi-ai';
const SSO_ISS = 'portal.qiza.my.id';
const SSO_AUD = 'animasi.qiza.my.id';

export interface QizaStudentProfile {
  user_id: string;
  email?: string;
  role?: string;
  is_admin?: boolean;
  is_unlimited?: boolean;
  name: string;
  jenjang?: string;
  kelas?: string;
  plan?: string;
  credits: number;
  isUnlimited?: boolean;
  isAdmin?: boolean;
}

export function isPortalCreditsEnabled(): boolean {
  return (
    process.env.USE_PORTAL_CREDITS === 'true' &&
    Boolean((process.env.QIZA_INTERNAL_API_SECRET || '').trim())
  );
}

function getPortalInternalSecret(): string {
  return (process.env.QIZA_INTERNAL_API_SECRET || '').trim();
}

function parseCsvEnvSet(rawValue: string | undefined, lowercase = false): Set<string> {
  if (!rawValue) return new Set();
  return new Set(
    rawValue
      .split(',')
      .map((entry) => (lowercase ? entry.trim().toLowerCase() : entry.trim()))
      .filter(Boolean)
  );
}

export function hasUnlimitedCredits(
  user?: (Partial<QizaStudentProfile> & { id?: string }) | null
): boolean {
  if (!user) return false;
  if (user.is_unlimited === true || user.isUnlimited === true) {
    return true;
  }
  if (String(user.role || '').trim().toUpperCase() === 'ADMIN') {
    return true;
  }
  if (String(user.plan || '').trim().toLowerCase() === 'admin') {
    return true;
  }
  const allowedEmails = parseCsvEnvSet(process.env.UNLIMITED_CREDIT_EMAILS, true);
  const userEmail = String(user.email || '').trim().toLowerCase();
  if (userEmail && allowedEmails.has(userEmail)) {
    return true;
  }
  const allowedUserIds = parseCsvEnvSet(process.env.UNLIMITED_CREDIT_USER_IDS, false);
  const userId = String(user.user_id || user.id || '').trim();
  if (userId && allowedUserIds.has(userId)) {
    return true;
  }
  return false;
}

export interface QizaSessionData {
  ssoToken: string;
  student: QizaStudentProfile;
  iat: number;
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      qizaSession?: QizaSessionData;
    }
  }
}

// ==========================================
// 1. NEON POSTGRESQL POOL & AUTO-MIGRATION
// ==========================================
function buildPgSslConfig(connectionString?: string): boolean | { rejectUnauthorized: false } {
  if (!connectionString) return false;
  if (
    IS_PRODUCTION ||
    connectionString.includes('neon.tech') ||
    connectionString.includes('sslmode=require')
  ) {
    return { rejectUnauthorized: false };
  }
  return false;
}

const databaseUrl = process.env.DATABASE_URL?.trim();
const directDatabaseUrl = process.env.DATABASE_URL_UNPOOLED?.trim() || databaseUrl;

const pool = databaseUrl
  ? new Pool({
      connectionString: databaseUrl,
      ssl: buildPgSslConfig(databaseUrl),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    })
  : null;

if (pool) {
  pool.on('error', (err) => {
    console.error('[DB] Unexpected idle pool client error:', err.message);
  });
}

async function initializeDatabase(): Promise<void> {
  if (!directDatabaseUrl) {
    console.warn(
      '[DB] DATABASE_URL belum dikonfigurasi. Fitur simpan proyek PostgreSQL tidak aktif.'
    );
    return;
  }

  // Jalankan DDL migrasi melalui koneksi direct/unpooled sesuai best practice Neon
  const migrationPool = new Pool({
    connectionString: directDatabaseUrl,
    ssl: buildPgSslConfig(directDatabaseUrl),
    max: 1,
    connectionTimeoutMillis: 15000
  });

  try {
    await migrationPool.query(`
      CREATE TABLE IF NOT EXISTS qiza_animasi_projects (
        id UUID PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        character_bible TEXT,
        scenes JSONB NOT NULL DEFAULT '[]'::jsonb,
        credits_spent INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_qiza_animasi_projects_user_id
        ON qiza_animasi_projects(user_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS qiza_animasi_credit_accounts (
        user_id TEXT PRIMARY KEY,
        balance INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS qiza_animasi_credit_ledger (
        id UUID PRIMARY KEY,
        user_id TEXT NOT NULL,
        idempotency_key TEXT UNIQUE,
        job_id TEXT,
        cost INTEGER NOT NULL,
        status TEXT NOT NULL,
        refunded BOOLEAN NOT NULL DEFAULT FALSE,
        ref_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_qiza_animasi_ledger_job
        ON qiza_animasi_credit_ledger(user_id, job_id);

      CREATE TABLE IF NOT EXISTS qiza_animasi_jobs (
        job_id TEXT PRIMARY KEY,
        creator_id TEXT NOT NULL,
        user_name TEXT,
        project_id UUID,
        scene_index INTEGER,
        job_type TEXT NOT NULL DEFAULT 'single',
        status TEXT NOT NULL DEFAULT 'queued',
        idea TEXT,
        title TEXT,
        style TEXT,
        aspect_ratio TEXT,
        prompt TEXT,
        video_url TEXT,
        thumbnail_url TEXT,
        error_user TEXT,
        error_internal TEXT,
        ref_id TEXT,
        credit_ledger_id TEXT,
        refunded BOOLEAN NOT NULL DEFAULT FALSE,
        delivered_to_project BOOLEAN NOT NULL DEFAULT FALSE,
        auto_retry_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );
      ALTER TABLE qiza_animasi_jobs
        ADD COLUMN IF NOT EXISTS auto_retry_count INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX IF NOT EXISTS idx_qiza_animasi_jobs_creator
        ON qiza_animasi_jobs(creator_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_qiza_animasi_jobs_status
        ON qiza_animasi_jobs(status, updated_at ASC);

      CREATE TABLE IF NOT EXISTS qiza_animasi_error_logs (
        id UUID PRIMARY KEY,
        ref_id TEXT NOT NULL,
        source TEXT NOT NULL,
        route TEXT,
        step TEXT,
        creator_id TEXT,
        user_name TEXT,
        job_id TEXT,
        http_status INTEGER,
        code TEXT,
        error_user TEXT,
        error_internal TEXT,
        deduction_status TEXT,
        category TEXT,
        auto_retry_attempted BOOLEAN NOT NULL DEFAULT FALSE,
        auto_retry_count INTEGER NOT NULL DEFAULT 0,
        resolution_status TEXT,
        action_hint TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE qiza_animasi_error_logs
        ADD COLUMN IF NOT EXISTS category TEXT;
      ALTER TABLE qiza_animasi_error_logs
        ADD COLUMN IF NOT EXISTS auto_retry_attempted BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE qiza_animasi_error_logs
        ADD COLUMN IF NOT EXISTS auto_retry_count INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE qiza_animasi_error_logs
        ADD COLUMN IF NOT EXISTS resolution_status TEXT;
      ALTER TABLE qiza_animasi_error_logs
        ADD COLUMN IF NOT EXISTS action_hint TEXT;
      CREATE INDEX IF NOT EXISTS idx_qiza_animasi_error_logs_created
        ON qiza_animasi_error_logs(created_at DESC);
    `);
    console.log('[DB] Tabel qiza_animasi_projects, jobs & error_logs siap di Neon PostgreSQL.');
  } catch (err) {
    console.error('[DB] Gagal inisialisasi tabel PostgreSQL:', err);
  } finally {
    await migrationPool.end().catch(() => {});
  }
}

// ==========================================
// 2. HELPER SESSION HMAC & COOKIES
// ==========================================
function signSessionToken(payload: QizaSessionData): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): QizaSessionData | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as QizaSessionData;
    if (!parsed?.student?.user_id || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function extractSessionFromRequest(req: Request): QizaSessionData | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    const verified = verifySessionToken(bearer);
    if (verified) return verified;
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    return verifySessionToken(cookieToken);
  }

  return null;
}

function setSessionCookie(res: Response, signedToken: string): void {
  res.cookie(SESSION_COOKIE_NAME, signedToken, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: 'lax',
    maxAge: SESSION_TTL_MS,
    path: '/'
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: IS_PRODUCTION,
    sameSite: 'lax',
    path: '/'
  });
}

function requireQizaSession(req: Request, res: Response, next: NextFunction) {
  const session = extractSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({
      error: 'Sesi SSO tidak ditemukan atau sudah berakhir. Silakan masuk kembali lewat Portal Kelas Qiza.',
      code: 'SSO_TOKEN_EXPIRED'
    });
  }
  req.qizaSession = session;
  next();
}

function buildKeepsHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${KEEPS_API_KEY}`,
    ...(extra || {})
  };
}

function isValidUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

// ==========================================
// 3. EXPRESS APP & MIDDLEWARE
// ==========================================
const app = express();
app.set('trust proxy', 1);

const ALLOWED_CORS_ORIGINS = new Set<string>([
  'https://animasi.qiza.my.id',
  'https://qiza.my.id',
  ...(!IS_PRODUCTION ? ['http://localhost:3000'] : [])
]);

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (!origin) {
    return next();
  }

  if (ALLOWED_CORS_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  }

  if (req.path.startsWith('/api/')) {
    return res.status(403).json({
      error: 'Origin tidak diizinkan oleh kebijakan CORS.'
    });
  }

  return next();
});

app.use(express.json({ limit: '10mb' }));

// Health check (memverifikasi koneksi live ke Neon PostgreSQL)
app.get('/api/health', async (_req: Request, res: Response) => {
  let databaseStatus: 'connected' | 'unconfigured' | 'error' = 'unconfigured';
  if (pool) {
    try {
      await pool.query('SELECT 1');
      databaseStatus = 'connected';
    } catch (err) {
      console.error('[Health] Database ping error:', err);
      return res.status(503).json({
        status: 'degraded',
        service: 'animasi-ai',
        storage: 'postgresql',
        database: 'error',
        domain: 'animasi.qiza.my.id'
      });
    }
  }

  return res.json({
    status: 'ok',
    service: 'animasi-ai',
    storage: 'postgresql',
    database: databaseStatus,
    branch: process.env.NEON_BRANCH || 'production',
    domain: 'animasi.qiza.my.id'
  });
});

// ==========================================
// 4. RUTE SSO TERPUSAT PORTAL KELAS QIZA
// ==========================================
app.post('/api/sso/validate', async (req: Request, res: Response) => {
  const bodyToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const authHeader = req.headers.authorization;
  const headerToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const ssoToken = bodyToken || headerToken;

  if (!ssoToken) {
    return res.status(400).json({
      authenticated: false,
      code: 'SSO_TOKEN_MISSING',
      error: 'Token SSO tidak ditemukan di URL callback.'
    });
  }

  try {
    const portalRes = await fetch(`${QIZA_PORTAL_URL}/api/sso/validate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ssoToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        token: ssoToken,
        level: 1,
        app_slug: APP_SLUG,
        iss: SSO_ISS,
        aud: SSO_AUD
      })
    });

    const portalData = (await portalRes.json().catch(() => ({}))) as Record<string, any>;

    if (!portalRes.ok || portalData.valid !== true || portalData.allowed !== true) {
      return res.status(401).json({
        authenticated: false,
        code: portalData.code || 'SSO_TOKEN_EXPIRED',
        error:
          portalData.error ||
          portalData.message ||
          'Token SSO tidak valid atau sudah kedaluwarsa. Silakan masuk ulang lewat Portal Kelas Qiza.'
      });
    }

    const rawUser = portalData.student || portalData.user || portalData;
    const rawEmail = rawUser.email || rawUser.user_email || rawUser.mail;
    const student: QizaStudentProfile = {
      user_id: String(rawUser.user_id || rawUser.id || rawUser.sub || ''),
      email: typeof rawEmail === 'string' && rawEmail.trim() ? rawEmail.trim().toLowerCase() : undefined,
      role: typeof rawUser.role === 'string' ? rawUser.role.trim().toUpperCase() : undefined,
      is_admin: typeof rawUser.is_admin === 'boolean' ? rawUser.is_admin : undefined,
      is_unlimited: typeof rawUser.is_unlimited === 'boolean' ? rawUser.is_unlimited : undefined,
      name: String(rawUser.name || rawUser.full_name || 'Siswa Kelas Qiza'),
      jenjang: rawUser.jenjang ? String(rawUser.jenjang) : undefined,
      kelas: rawUser.kelas ? String(rawUser.kelas) : undefined,
      plan: rawUser.plan ? String(rawUser.plan) : undefined,
      credits: typeof rawUser.credits === 'number' ? rawUser.credits : Number(rawUser.credits || 0)
    };

    if (!student.user_id) {
      return res.status(401).json({
        authenticated: false,
        code: 'SSO_INVALID_PROFILE',
        error: 'Profil siswa tidak lengkap dari Portal Kelas Qiza.'
      });
    }

    const now = Date.now();
    const sessionPayload: QizaSessionData = {
      ssoToken,
      student,
      iat: now,
      exp: now + SESSION_TTL_MS
    };

    const signedSession = signSessionToken(sessionPayload);
    setSessionCookie(res, signedSession);
    const liveBalance = await ensureCreditAccount(student.user_id, student.credits).catch(
      () => student.credits
    );
    const isUnlimited = hasUnlimitedCredits(student);
    const isAdmin = hasAdminAccess(student, req);

    return res.json({
      authenticated: true,
      student: { ...student, credits: liveBalance, isUnlimited, isAdmin },
      isAdmin,
      sessionToken: signedSession
    });
  } catch (err: any) {
    console.error('[SSO] Error validasi ke portal:', err);
    return res.status(502).json({
      authenticated: false,
      code: 'SSO_PORTAL_UNREACHABLE',
      error: 'Tidak dapat menghubungi Portal Utama Kelas Qiza saat ini. Coba beberapa saat lagi.'
    });
  }
});

app.get('/api/sso/me', async (req: Request, res: Response) => {
  const session = extractSessionFromRequest(req);
  if (session) {
    const liveBalance = await ensureCreditAccount(
      session.student.user_id,
      session.student.credits
    ).catch(() => session.student.credits);
    const isAdmin = hasAdminAccess(session.student, req);
    return res.json({
      authenticated: true,
      isAdmin,
      student: {
        ...session.student,
        credits: liveBalance,
        isUnlimited: hasUnlimitedCredits(session.student),
        isAdmin
      }
    });
  }

  // Kemudahan pengembangan lokal saja saat DEV_BYPASS_SSO=true & NODE_ENV !== production
  if (!IS_PRODUCTION && DEV_BYPASS_SSO) {
    const now = Date.now();
    const devStudent: QizaStudentProfile = {
      user_id: 'dev-siswa-qiza-01',
      name: 'Bintang (Siswa Uji Lokal)',
      jenjang: 'SD',
      kelas: '5',
      plan: 'Mode Pengembang',
      credits: 100
    };
    const liveBalance = await ensureCreditAccount(devStudent.user_id, devStudent.credits).catch(
      () => devStudent.credits
    );
    const devSession: QizaSessionData = {
      ssoToken: 'dev-bypass-token',
      student: { ...devStudent, credits: liveBalance },
      iat: now,
      exp: now + SESSION_TTL_MS
    };
    const signedSession = signSessionToken(devSession);
    setSessionCookie(res, signedSession);
    return res.json({
      authenticated: true,
      student: devSession.student,
      sessionToken: signedSession,
      devBypass: true
    });
  }

  return res.status(401).json({
    authenticated: false,
    code: 'SSO_TOKEN_EXPIRED',
    error: 'Silakan masuk melalui Portal Utama Kelas Qiza (https://qiza.my.id).'
  });
});

app.get('/api/credits/balance', requireQizaSession, async (req: Request, res: Response) => {
  const student = req.qizaSession!.student;
  const balance = await ensureCreditAccount(student.user_id, student.credits).catch(
    () => student.credits
  );
  const isUnlimited = hasUnlimitedCredits(student);
  return res.json({
    balance,
    isUnlimited,
    costs: CREDIT_COSTS
  });
});

export function hasAdminAccess(
  user?: (Partial<QizaStudentProfile> & { id?: string }) | null,
  req?: Request
): boolean {
  const adminKey = (process.env.ADMIN_DIAGNOSTIC_KEY || '').trim();
  const headerKey = req ? String(req.headers['x-admin-key'] || '').trim() : '';
  if (adminKey && headerKey && headerKey === adminKey) {
    return true;
  }
  if (user?.is_admin === true || user?.isAdmin === true) {
    return true;
  }
  if (String(user?.role || '').trim().toUpperCase() === 'ADMIN') {
    return true;
  }
  if (String(user?.plan || '').trim().toLowerCase() === 'admin') {
    return true;
  }
  const adminUserIds = parseCsvEnvSet(process.env.ADMIN_USER_IDS, false);
  const uid = String(user?.user_id || user?.id || '').trim();
  if (uid && adminUserIds.has(uid)) {
    return true;
  }
  return false;
}

function isAdminRequest(req: Request): boolean {
  return hasAdminAccess(req.qizaSession?.student, req);
}

app.get('/api/admin/diagnostics', requireQizaSession, (req: Request, res: Response) => {
  if (!isAdminRequest(req)) {
    return res.status(403).json({
      error: 'Akses ditolak.'
    });
  }
  return res.json({
    diagnostics: ADMIN_DIAGNOSTICS_BUFFER
  });
});

app.get('/api/admin/credits/:userId', requireQizaSession, async (req: Request, res: Response) => {
  if (!isAdminRequest(req)) {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }
  const targetUserId = String(req.params.userId || '').trim();
  if (!targetUserId) {
    return res.status(400).json({ error: 'userId wajib diisi.' });
  }
  const balance = await ensureCreditAccount(targetUserId, 0);
  if (!pool) {
    const entries = Array.from(memCreditLedger.values()).filter((r) => r.userId === targetUserId);
    return res.json({ userId: targetUserId, balance, ledger: entries.slice(-20).reverse() });
  }
  const ledgerRes = await pool.query(
    `SELECT id, job_id, cost, status, refunded, ref_id, created_at
     FROM qiza_animasi_credit_ledger
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [targetUserId]
  );
  return res.json({ userId: targetUserId, balance, ledger: ledgerRes.rows });
});

app.post('/api/admin/credits/adjust', requireQizaSession, async (req: Request, res: Response) => {
  if (!isAdminRequest(req)) {
    return res.status(403).json({ error: 'Akses ditolak.' });
  }
  const targetUserId = String(req.body?.userId || '').trim();
  const amount = Math.floor(Number(req.body?.amount));
  const reason = String(req.body?.reason || 'admin_adjust').trim().slice(0, 120);
  if (!targetUserId || !Number.isFinite(amount) || amount === 0) {
    return res.status(400).json({ error: 'userId dan amount (!= 0) wajib valid.' });
  }

  await ensureCreditAccount(targetUserId, 0);
  if (!pool) {
    const curr = memCreditAccounts.get(targetUserId) ?? 0;
    const next = Math.max(0, curr + amount);
    memCreditAccounts.set(targetUserId, next);
    const id = crypto.randomUUID();
    memCreditLedger.set(id, {
      id,
      userId: targetUserId,
      idempotencyKey: `admin-${id}`,
      jobId: reason,
      cost: Math.abs(amount),
      status: amount > 0 ? 'admin_topup' : 'admin_deduct',
      refunded: false
    });
    return res.json({ ok: true, userId: targetUserId, balanceAfter: next });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const updated = await client.query(
      `UPDATE qiza_animasi_credit_accounts
       SET balance = GREATEST(0, balance + $2), updated_at = NOW()
       WHERE user_id = $1
       RETURNING balance`,
      [targetUserId, amount]
    );
    const ledgerId = crypto.randomUUID();
    await client.query(
      `INSERT INTO qiza_animasi_credit_ledger (id, user_id, idempotency_key, job_id, cost, status, refunded)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE)`,
      [
        ledgerId,
        targetUserId,
        `admin-${ledgerId}`,
        reason,
        Math.abs(amount),
        amount > 0 ? 'admin_topup' : 'admin_deduct'
      ]
    );
    await client.query('COMMIT');
    return res.json({
      ok: true,
      userId: targetUserId,
      balanceAfter: Number(updated.rows[0]?.balance ?? 0)
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    return res.status(500).json({ error: 'Gagal menyesuaikan saldo.' });
  } finally {
    client.release();
  }
});

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const adminKey = (process.env.ADMIN_DIAGNOSTIC_KEY || '').trim();
  const headerKey = String(req.headers['x-admin-key'] || '').trim();
  if (adminKey && headerKey && headerKey === adminKey) {
    next();
    return;
  }
  const session = extractSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'Sesi atau kunci admin tidak valid.' });
    return;
  }
  req.qizaSession = session;
  if (!hasAdminAccess(session.student, req)) {
    res.status(403).json({ error: 'Akses ditolak. Khusus admin.' });
    return;
  }
  next();
}

function normalizeAdminStyleLabel(rawStyle?: string | null): string {
  const s = String(rawStyle || '').trim();
  const lower = s.toLowerCase();
  if (
    lower === 'lego' ||
    lower === 'toy brick world' ||
    lower === 'toyblocks' ||
    lower === 'toy_brick' ||
    lower === 'dunia balok'
  ) {
    return 'Lego';
  }
  if (lower === 'roblox') return 'Roblox';
  if (lower === 'minecraft') return 'Minecraft';
  return s || 'Kartun 3D';
}

app.get('/api/admin/videos', requireAdminAuth, async (req: Request, res: Response) => {
  const statusFilter = String(req.query.status || '').trim().toLowerCase();
  const searchFilter = String(req.query.search || req.query.user_id || '').trim().toLowerCase();
  const styleFilter = String(req.query.style || '').trim().toLowerCase();

  try {
    let jobRows: PersistedJobRecord[] = [];
    let projectRows: any[] = [];

    if (!pool) {
      jobRows = Array.from(memJobsMap.values());
      projectRows = Array.from(memProjectsMap.values());
    } else {
      const [jobsRes, projectsRes] = await Promise.all([
        pool.query(`SELECT * FROM qiza_animasi_jobs ORDER BY created_at DESC LIMIT 200`),
        pool.query(`SELECT id, user_id, title, scenes, created_at, updated_at FROM qiza_animasi_projects ORDER BY updated_at DESC LIMIT 200`)
      ]);
      jobRows = jobsRes.rows as PersistedJobRecord[];
      projectRows = projectsRes.rows;
    }

    const items: any[] = [];
    const seenVideoUrls = new Set<string>();
    const seenJobIds = new Set<string>();

    for (const j of jobRows) {
      if (j.job_id) seenJobIds.add(j.job_id);
      if (j.video_url) seenVideoUrls.add(j.video_url);
      items.push({
        id: j.job_id,
        job_id: j.job_id,
        creator_id: j.creator_id,
        user_name: j.user_name || j.creator_id,
        title: j.title || (j.idea ? j.idea.slice(0, 60) : 'Animasi Qiza'),
        idea: j.idea || '',
        style: normalizeAdminStyleLabel(j.style),
        aspect_ratio: j.aspect_ratio || 'landscape',
        status: j.status,
        video_url: j.video_url || null,
        created_at: j.created_at,
        updated_at: j.updated_at,
        completed_at: j.completed_at || null,
        refunded: Boolean(j.refunded),
        credit_ledger_id: j.credit_ledger_id || null,
        ref_id: j.ref_id || null,
        error_internal: j.error_internal || null,
        source: 'jobs'
      });
    }

    for (const p of projectRows) {
      const scenes = Array.isArray(p.scenes) ? p.scenes : [];
      for (const sc of scenes) {
        const videoUrl = typeof sc?.videoPath === 'string' ? sc.videoPath.trim() : '';
        if (!videoUrl || seenVideoUrls.has(videoUrl)) continue;
        seenVideoUrls.add(videoUrl);
        const fileId = sc?.videoFileName || videoUrl.split('/').pop() || `${p.id}-${sc?.sceneNumber || 1}`;
        items.push({
          id: `proj:${p.id}:${fileId}`,
          job_id: null,
          creator_id: p.user_id,
          user_name: p.user_id,
          title: sc?.title || p.title || 'Proyek Tersimpan',
          idea: sc?.idea || '',
          style: normalizeAdminStyleLabel(sc?.style),
          aspect_ratio: sc?.aspectRatio || 'landscape',
          status: 'completed',
          video_url: videoUrl,
          created_at: sc?.createdAt || p.created_at,
          updated_at: p.updated_at,
          completed_at: sc?.createdAt || p.updated_at,
          refunded: false,
          credit_ledger_id: null,
          ref_id: null,
          error_internal: null,
          source: 'projects'
        });
      }
    }

    const filtered = items
      .filter((item) => {
        if (statusFilter && statusFilter !== 'all' && String(item.status).toLowerCase() !== statusFilter) {
          return false;
        }
        if (styleFilter && styleFilter !== 'all' && String(item.style).toLowerCase() !== styleFilter) {
          return false;
        }
        if (searchFilter) {
          const hay = `${item.creator_id} ${item.user_name} ${item.title} ${item.idea} ${item.job_id || ''}`.toLowerCase();
          if (!hay.includes(searchFilter)) return false;
        }
        return true;
      })
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

    return res.json({ videos: filtered.slice(0, 150) });
  } catch (err: any) {
    console.error('[Admin Videos] Error:', err);
    return res.status(500).json({ error: 'Gagal memuat library video admin.' });
  }
});

app.get('/api/admin/videos/:id/download', requireAdminAuth, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const targetId = String(req.params.id || '').trim();
  if (!targetId) {
    return res.status(400).json({ error: 'ID video wajib diisi.' });
  }

  let resolvedVideoUrl: string | null = null;
  let downloadTitle = 'qiza-animasi';

  if (targetId.startsWith('proj:')) {
    const parts = targetId.split(':');
    const projectId = parts[1];
    const fileKey = parts.slice(2).join(':');
    let proj: any = null;
    if (!pool) {
      proj = memProjectsMap.get(projectId) || null;
    } else if (isValidUuid(projectId)) {
      const pRes = await pool.query(`SELECT title, scenes FROM qiza_animasi_projects WHERE id = $1`, [projectId]);
      proj = pRes.rows[0] || null;
    }
    const scenes = Array.isArray(proj?.scenes) ? proj.scenes : [];
    const matched = scenes.find(
      (s: any) =>
        s &&
        (s.videoFileName === fileKey ||
          (typeof s.videoPath === 'string' && s.videoPath.endsWith(`/${fileKey}`)))
    );
    if (matched?.videoPath) {
      resolvedVideoUrl = String(matched.videoPath).trim();
      downloadTitle = String(matched.title || proj?.title || 'qiza-animasi');
    }
  } else {
    const job = await getPersistedJobById(targetId).catch(() => null);
    if (job?.video_url) {
      resolvedVideoUrl = job.video_url;
      downloadTitle = job.title || `qiza-${job.job_id}`;
    }
  }

  if (!resolvedVideoUrl) {
    return res.status(404).json({ error: 'Video tidak ditemukan di database.' });
  }

  // Strictly validate relative studio path (prevent SSRF to arbitrary external hosts)
  const fileName = resolvedVideoUrl.split('/').pop()?.split('?')[0] || '';
  if (!resolvedVideoUrl.startsWith('/api/v1/videos/') || !fileName) {
    return res.status(400).json({ error: 'Path video di database tidak valid.' });
  }

  try {
    const upstream = await fetch(`${KEEPS_API_URL}/api/v1/videos/${encodeURIComponent(fileName)}`, {
      method: 'GET',
      headers: buildKeepsHeaders()
    });
    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: 'File video belum tersedia di server studio.' });
    }
    const safeSlug =
      downloadTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'qiza-animasi';
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}.mp4"`);
    if (upstream.body) {
      const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeWebReadableStream);
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (err: any) {
    return res.status(502).json({ error: 'Gagal mengunduh file video dari studio.' });
  }
});

app.get('/api/admin/bot/summary', requireAdminAuth, async (_req: Request, res: Response) => {
  try {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    if (!pool) {
      const jobs = Array.from(memJobsMap.values());
      return res.json({
        queued: jobs.filter((j) => j.status === 'queued').length,
        processing: jobs.filter((j) => j.status === 'processing').length,
        completedTotal: jobs.filter((j) => j.status === 'completed').length,
        completedToday: jobs.filter(
          (j) => j.status === 'completed' && String(j.completed_at || j.updated_at).startsWith(todayPrefix)
        ).length,
        failedToday: jobs.filter(
          (j) => j.status === 'failed' && String(j.updated_at).startsWith(todayPrefix)
        ).length,
        totalProjects: memProjectsMap.size,
        recentErrors24h: memErrorLogs.filter((e) => e.created_at >= dayAgoIso).length,
        uptimeSeconds: Math.floor(process.uptime())
      });
    }

    const [jobsStats, projectsCount, errorsCount] = await Promise.all([
      pool.query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'queued')::int AS queued,
          COUNT(*) FILTER (WHERE status = 'processing')::int AS processing,
          COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_total,
          COUNT(*) FILTER (WHERE status = 'completed' AND COALESCE(completed_at, updated_at) >= CURRENT_DATE)::int AS completed_today,
          COUNT(*) FILTER (WHERE status = 'failed' AND updated_at >= CURRENT_DATE)::int AS failed_today
        FROM qiza_animasi_jobs
      `),
      pool.query(`SELECT COUNT(*)::int AS total FROM qiza_animasi_projects`),
      pool.query(
        `SELECT COUNT(*)::int AS total FROM qiza_animasi_error_logs WHERE created_at >= NOW() - INTERVAL '24 hours'`
      )
    ]);

    const row = jobsStats.rows[0] || {};
    return res.json({
      queued: Number(row.queued || 0),
      processing: Number(row.processing || 0),
      completedTotal: Number(row.completed_total || 0),
      completedToday: Number(row.completed_today || 0),
      failedToday: Number(row.failed_today || 0),
      totalProjects: Number(projectsCount.rows[0]?.total || 0),
      recentErrors24h: Number(errorsCount.rows[0]?.total || 0),
      uptimeSeconds: Math.floor(process.uptime())
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Gagal mengambil ringkasan bot admin.' });
  }
});

app.get('/api/admin/bot/errors', requireAdminAuth, async (req: Request, res: Response) => {
  const rawLimit = Number(req.query.limit || 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(25, Math.max(1, Math.floor(rawLimit))) : 10;
  try {
    if (!pool) {
      return res.json({ errors: memErrorLogs.slice(0, limit) });
    }
    const result = await pool.query(
      `SELECT id, ref_id, source, route, step, creator_id, user_name, job_id,
              http_status, code, error_user, error_internal, deduction_status,
              category, auto_retry_attempted, auto_retry_count, resolution_status, action_hint,
              created_at
       FROM qiza_animasi_error_logs
       ORDER BY created_at DESC
       LIMIT $1`,
      [limit]
    );
    return res.json({ errors: result.rows });
  } catch (err: any) {
    return res.status(500).json({ error: 'Gagal mengambil daftar error log.' });
  }
});

app.post('/api/admin/bot/test-telegram', requireAdminAuth, async (req: Request, res: Response) => {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  const dryRun = Boolean(req.body?.dryRun);
  if (!botToken || !chatId) {
    return res.status(dryRun ? 200 : 503).json({
      ok: dryRun,
      telegramConfigured: false,
      sent: false,
      message: 'TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum dikonfigurasi.'
    });
  }
  const refId = `TEST-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const sent = dryRun
    ? true
    : await sendAdminTelegramAlert({
        refId,
        source: 'backend',
        route: 'POST /api/admin/bot/test-telegram',
        creatorId: req.qizaSession?.student.user_id || 'ADMIN_KEY',
        userName: req.qizaSession?.student.name || 'Admin',
        httpStatus: 200,
        code: 'TELEGRAM_TEST',
        category: 'UNKNOWN_OR_UI_ERROR',
        autoRetryAttempted: false,
        autoRetryCount: 0,
        actionHint: 'Tes koneksi alert Telegram berhasil.',
        errorInternal: 'Admin triggered Telegram connectivity test.',
        deductionStatus: 'none',
        refunded: false,
        bypassDedup: true
      });
  return res.status(sent ? 200 : 502).json({
    ok: sent,
    telegramConfigured: true,
    sent,
    refId
  });
});

app.get('/api/admin/bot/balance', requireAdminAuth, async (req: Request, res: Response) => {
  const targetUserId = String(req.query.user_id || '').trim();
  if (!targetUserId) {
    return res.status(400).json({ error: 'Parameter user_id wajib diisi.' });
  }
  const isUnlimited = hasUnlimitedCredits({ user_id: targetUserId });
  if (!pool) {
    if (!memCreditAccounts.has(targetUserId) && !isUnlimited) {
      return res.status(404).json({ error: 'Akun siswa tidak ditemukan.' });
    }
    const balance = memCreditAccounts.get(targetUserId) ?? 0;
    const ledgerEntries = Array.from(memCreditLedger.values())
      .filter((r) => r.userId === targetUserId)
      .reverse();
    return res.json({
      user_id: targetUserId,
      balance,
      isUnlimited,
      ledgerCount: ledgerEntries.length,
      recentLedger: ledgerEntries.slice(0, 5)
    });
  }
  const accRes = await pool.query(
    `SELECT balance FROM qiza_animasi_credit_accounts WHERE user_id = $1`,
    [targetUserId]
  );
  if (accRes.rows.length === 0 && !isUnlimited) {
    return res.status(404).json({ error: 'Akun siswa tidak ditemukan.' });
  }
  const balance = Number(accRes.rows[0]?.balance ?? 0);
  const [countRes, ledgerRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM qiza_animasi_credit_ledger WHERE user_id = $1`, [
      targetUserId
    ]),
    pool.query(
      `SELECT id, job_id, cost, status, refunded, ref_id, created_at
       FROM qiza_animasi_credit_ledger
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 5`,
      [targetUserId]
    )
  ]);
  return res.json({
    user_id: targetUserId,
    balance,
    isUnlimited,
    ledgerCount: Number(countRes.rows[0]?.total || 0),
    recentLedger: ledgerRes.rows
  });
});

app.post('/api/sso/logout', (_req: Request, res: Response) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ==========================================
// 5. PROXY TERPROTEKSI STUDIO VIDEO AI (KEEPS-API)
// ==========================================
function ensureKeepsConfigured(res: Response): boolean {
  if (!KEEPS_API_KEY) {
    res.status(500).json({
      error: 'KEEPS_API_KEY belum dikonfigurasi di server.'
    });
    return false;
  }
  return true;
}

async function forwardJsonProxy(
  res: Response,
  targetUrl: string,
  init: RequestInit,
  context?: { route: string; userId?: string; jobId?: string }
): Promise<void> {
  try {
    const upstream = await fetch(targetUrl, init);
    const text = await upstream.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }

    if (!upstream.ok) {
      const sanitized = sanitizeStudioError({
        route: context?.route || targetUrl,
        userId: context?.userId,
        jobId: context?.jobId,
        status: upstream.status,
        rawBody: parsed && Object.keys(parsed).length > 0 ? parsed : text
      });
      res.status(sanitized.httpStatus).json(sanitized.body);
      return;
    }

    if (parsed && Object.keys(parsed).length > 0) {
      res.status(upstream.status).json(parsed);
      return;
    }
    res.status(upstream.status).json({ ok: true });
  } catch (err: any) {
    const sanitized = sanitizeStudioError({
      route: context?.route || targetUrl,
      userId: context?.userId,
      jobId: context?.jobId,
      status: 502,
      error: err
    });
    res.status(sanitized.httpStatus).json(sanitized.body);
  }
}

// ==========================================
// 4B. DUAL-TIER ERROR SANITIZER & ATOMIC CREDITS
// ==========================================
interface AdminDiagnosticEntry {
  timestamp: string;
  refId: string;
  route: string;
  userId?: string;
  jobId?: string;
  httpStatus: number;
  code: string;
  rawError: string;
  deductionStatus?: string;
}

const ADMIN_DIAGNOSTICS_BUFFER: AdminDiagnosticEntry[] = [];

function scrubSensitiveText(input: unknown): string {
  const raw =
    typeof input === 'string'
      ? input
      : input && typeof input === 'object'
      ? JSON.stringify(input)
      : String(input || '');
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(api[_-]?key|token|secret|password|cookie)\s*[:=]\s*[^\s,;}"']+/gi, '$1=[REDACTED]')
    .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, '[REDACTED_DB_URL]')
    .slice(0, 1000);
}

export interface PersistedJobRecord {
  job_id: string;
  creator_id: string;
  user_name?: string | null;
  project_id?: string | null;
  scene_index?: number | null;
  job_type: 'single' | 'episode_scene' | 'merge';
  status: 'submitting' | 'queued' | 'processing' | 'completed' | 'failed';
  idea?: string | null;
  title?: string | null;
  style?: string | null;
  aspect_ratio?: string | null;
  prompt?: string | null;
  video_url?: string | null;
  thumbnail_url?: string | null;
  error_user?: string | null;
  error_internal?: string | null;
  ref_id?: string | null;
  credit_ledger_id?: string | null;
  refunded: boolean;
  delivered_to_project: boolean;
  auto_retry_count?: number;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export type StudioErrorCategory =
  | 'TRANSIENT_NETWORK'
  | 'UPSTREAM_CAPTCHA_FAILED'
  | 'UNUSUAL_ACTIVITY_OR_ACCOUNT'
  | 'RATE_LIMITED'
  | 'PROMPT_OR_SCHEMA_FIXABLE'
  | 'POLICY_OR_CLIENT_INPUT'
  | 'UNKNOWN_OR_UI_ERROR';

export type ErrorResolutionStatus =
  | 'resolved_auto'
  | 'escalated_telegram'
  | 'user_action_required'
  | 'telegram_skipped_no_env';

export interface PersistedErrorLogRecord {
  id: string;
  ref_id: string;
  source: 'backend' | 'reconciler' | 'frontend';
  route?: string | null;
  step?: string | null;
  creator_id?: string | null;
  user_name?: string | null;
  job_id?: string | null;
  http_status?: number | null;
  code?: string | null;
  error_user?: string | null;
  error_internal?: string | null;
  deduction_status?: string | null;
  category?: StudioErrorCategory | null;
  auto_retry_attempted?: boolean;
  auto_retry_count?: number;
  resolution_status?: ErrorResolutionStatus | null;
  action_hint?: string | null;
  created_at: string;
}

export function classifyStudioError(params: {
  status?: number;
  rawText?: string;
  source?: 'backend' | 'reconciler' | 'frontend';
}): { category: StudioErrorCategory; retryable: boolean; actionHint: string } {
  const status = Number(params.status || 0);
  const lower = String(params.rawText || '').toLowerCase();

  if (
    lower.includes('failed to obtain recaptcha token') ||
    lower.includes('recaptcha') ||
    lower.includes('captcha')
  ) {
    return {
      category: 'UPSTREAM_CAPTCHA_FAILED',
      retryable: false,
      actionHint:
        'Solver reCAPTCHA di Flow2API IdeaPad gagal (sering karena poin YesCaptcha habis) — cek saldo YesCaptcha & log container flow2api di IdeaPad.'
    };
  }

  if (
    lower.includes('unusual_activity') ||
    lower.includes('public_error_unusual_activity') ||
    lower.includes('没有可用') ||
    lower.includes('重新同步 google cookies') ||
    lower.includes('is_active') ||
    lower.includes('redirected:about') ||
    lower.includes('quota') ||
    (lower.includes('token') &&
      (lower.includes('exhaust') ||
        lower.includes('cooldown') ||
        lower.includes('disable') ||
        lower.includes('pool') ||
        lower.includes('expired')))
  ) {
    return {
      category: 'UNUSUAL_ACTIVITY_OR_ACCOUNT',
      retryable: false,
      actionHint: 'Cek akun Flow2API di IdeaPad / jalankan flow_autosync atau /refresh.'
    };
  }

  if (status === 429 || lower.includes('rate limit') || lower.includes('too many')) {
    return {
      category: 'RATE_LIMITED',
      retryable: true,
      actionHint: 'Rate limit upstream (429). Tunggu sebentar sebelum coba ulang.'
    };
  }

  if (
    status === 400 ||
    status === 401 ||
    status === 402 ||
    status === 403 ||
    status === 422 ||
    lower.includes('insufficient') ||
    lower.includes('safety') ||
    lower.includes('policy') ||
    lower.includes('sso_token_expired')
  ) {
    return {
      category: 'POLICY_OR_CLIENT_INPUT',
      retryable: false,
      actionHint:
        status === 402 || lower.includes('insufficient')
          ? 'Saldo kredit siswa tidak cukup.'
          : lower.includes('safety') || lower.includes('policy')
          ? 'Prompt ditolak filter keamanan; minta siswa ubah kata cerita.'
          : 'Periksa input atau sesi login siswa.'
    };
  }

  if (
    lower.includes('json') ||
    lower.includes('unexpected token') ||
    lower.includes('empty action') ||
    lower.includes('storyboard') ||
    lower.includes('parse') ||
    lower.includes('char limit')
  ) {
    return {
      category: 'PROMPT_OR_SCHEMA_FIXABLE',
      retryable: true,
      actionHint: 'Output LLM tidak valid/kosong. Cek respons enhance/storyboard.'
    };
  }

  if (
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status >= 500 ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('econnreset') ||
    lower.includes('econnrefused') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      category: 'TRANSIENT_NETWORK',
      retryable: true,
      actionHint: 'Gangguan jaringan/upstream sementara. Cek status keeps-api & koneksi IdeaPad.'
    };
  }

  return {
    category: 'UNKNOWN_OR_UI_ERROR',
    retryable: false,
    actionHint:
      params.source === 'frontend'
        ? 'Error UI di browser siswa. Cek stack trace & route frontend.'
        : 'Periksa log server animasi.qiza.my.id untuk detail error.'
  };
}

function parseJsonLoose(rawText: string): Record<string, any> {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {
        // continue
      }
    }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return {};
      }
    }
    return {};
  }
}

async function fetchWithBoundedRetry(params: {
  url: string;
  init: RequestInit;
  maxRetries: number;
  backoffMs?: number;
  validateParsed?: (parsed: Record<string, any>, status: number) => boolean;
}): Promise<{
  response: globalThis.Response | null;
  text: string;
  parsed: Record<string, any>;
  error: unknown;
  attempts: number;
  retriesAttempted: number;
}> {
  const maxAttempts = Math.max(1, 1 + Math.min(2, Math.max(0, params.maxRetries)));
  const backoffMs = params.backoffMs ?? 1200;
  let lastResponse: globalThis.Response | null = null;
  let lastText = '';
  let lastParsed: Record<string, any> = {};
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(params.url, params.init);
      const text = await res.text();
      const parsed = parseJsonLoose(text);
      lastResponse = res;
      lastText = text;
      lastParsed = parsed;
      lastError = null;

      const valid =
        res.ok && (!params.validateParsed || params.validateParsed(parsed, res.status));
      if (valid) {
        return {
          response: res,
          text,
          parsed,
          error: null,
          attempts: attempt,
          retriesAttempted: attempt - 1
        };
      }

      const rawDetail =
        Object.keys(parsed).length > 0 ? JSON.stringify(parsed) : text || `HTTP ${res.status}`;
      const { retryable } = classifyStudioError({
        status: res.status,
        rawText: rawDetail
      });
      if (!retryable || attempt >= maxAttempts) {
        return {
          response: res,
          text,
          parsed,
          error: null,
          attempts: attempt,
          retriesAttempted: attempt - 1
        };
      }
    } catch (err) {
      lastResponse = null;
      lastText = '';
      lastParsed = {};
      lastError = err;
      const { retryable } = classifyStudioError({
        status: 502,
        rawText: (err as any)?.message || String(err)
      });
      if (!retryable || attempt >= maxAttempts) {
        return {
          response: null,
          text: '',
          parsed: {},
          error: err,
          attempts: attempt,
          retriesAttempted: attempt - 1
        };
      }
    }
    await new Promise((r) => setTimeout(r, backoffMs * attempt));
  }

  return {
    response: lastResponse,
    text: lastText,
    parsed: lastParsed,
    error: lastError,
    attempts: maxAttempts,
    retriesAttempted: maxAttempts - 1
  };
}

const memJobsMap = new Map<string, PersistedJobRecord>();
const memErrorLogs: PersistedErrorLogRecord[] = [];
const memProjectsMap = new Map<string, any>();

const TELEGRAM_DEDUP_MAP = new Map<string, number>();
let telegramBurstWindowStart = Date.now();
let telegramBurstCount = 0;
let telegramMissingWarned = false;

function formatWibTimestamp(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      dateStyle: 'short',
      timeStyle: 'medium'
    }).format(date) + ' WIB';
  } catch {
    return date.toISOString();
  }
}

export interface TelegramAlertPayload {
  refId: string;
  source: 'backend' | 'reconciler' | 'frontend';
  route?: string;
  step?: string;
  creatorId?: string;
  userName?: string;
  jobId?: string;
  style?: string;
  action?: string;
  httpStatus?: number;
  code?: string;
  category?: StudioErrorCategory;
  autoRetryAttempted?: boolean;
  autoRetryCount?: number;
  retryOutcome?: string;
  actionHint?: string;
  errorInternal: string;
  deductionStatus?: string;
  refunded?: boolean;
  bypassDedup?: boolean;
}

export async function sendAdminTelegramAlert(payload: TelegramAlertPayload): Promise<boolean> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) {
    if (!telegramMissingWarned) {
      telegramMissingWarned = true;
      console.warn('[Telegram] TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID belum diset; alert Telegram dilewati.');
    }
    return false;
  }

  const now = Date.now();
  if (!payload.bypassDedup) {
    const snippet = scrubSensitiveText(payload.errorInternal).slice(0, 120);
    const dedupKey = `${payload.source}|${payload.code || ''}|${payload.creatorId || ''}|${snippet}`;
    const lastSent = TELEGRAM_DEDUP_MAP.get(dedupKey);
    if (lastSent && now - lastSent < 60_000) {
      return false;
    }

    if (now - telegramBurstWindowStart >= 60_000) {
      telegramBurstWindowStart = now;
      telegramBurstCount = 0;
    }
    if (telegramBurstCount >= 12) {
      return false;
    }

    TELEGRAM_DEDUP_MAP.set(dedupKey, now);
    if (TELEGRAM_DEDUP_MAP.size > 300) {
      for (const [k, ts] of TELEGRAM_DEDUP_MAP.entries()) {
        if (now - ts > 120_000) TELEGRAM_DEDUP_MAP.delete(k);
      }
    }
    telegramBurstCount += 1;
  }

  const retrySummary = payload.autoRetryAttempted
    ? `ya (${payload.autoRetryCount ?? 1}x${payload.retryOutcome ? ` - ${payload.retryOutcome}` : ''})`
    : `tidak (${payload.autoRetryCount ?? 0}x)`;

  const lines = [
    `[QIZA ANIMASI ALERT] ${payload.refId}`,
    `Waktu: ${formatWibTimestamp()}`,
    `Sumber: ${payload.source.toUpperCase()} | Status: ${payload.httpStatus ?? '-'} (${payload.code || 'ERROR'})`,
    `Kategori: ${payload.category || 'UNKNOWN_OR_UI_ERROR'} | Auto-Retry: ${retrySummary}`,
    `Route/Step: ${payload.route || '-'}${payload.step ? ` / ${payload.step}` : ''}`,
    `Creator: ${payload.userName || '-'} (${payload.creatorId || '-'})`,
    `Job ID: ${payload.jobId || '-'}`,
    payload.style || payload.action ? `Style/Action: ${payload.style || '-'} / ${payload.action || '-'}` : '',
    `Kredit/Refund: ${payload.deductionStatus || '-'} (refunded=${Boolean(payload.refunded)})`,
    `Detail: ${scrubSensitiveText(payload.errorInternal).slice(0, 1200)}`,
    payload.actionHint ? `Saran: ${payload.actionHint}` : ''
  ].filter(Boolean);

  const text = lines.join('\n').slice(0, 4000);
  const apiBase = (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
  try {
    const res = await fetch(`${apiBase}/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true
      }),
      signal: AbortSignal.timeout(4000)
    });
    if (!res.ok) {
      console.warn(`[Telegram] Gagal kirim alert: HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn('[Telegram] Error kirim alert:', err?.message || String(err));
    return false;
  }
}

async function persistErrorLog(record: PersistedErrorLogRecord): Promise<void> {
  memErrorLogs.unshift(record);
  if (memErrorLogs.length > 200) {
    memErrorLogs.length = 200;
  }
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO qiza_animasi_error_logs
        (id, ref_id, source, route, step, creator_id, user_name, job_id, http_status, code, error_user, error_internal, deduction_status, category, auto_retry_attempted, auto_retry_count, resolution_status, action_hint)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)`,
      [
        record.id,
        record.ref_id,
        record.source,
        record.route ?? null,
        record.step ?? null,
        record.creator_id ?? null,
        record.user_name ?? null,
        record.job_id ?? null,
        record.http_status ?? null,
        record.code ?? null,
        record.error_user ?? null,
        record.error_internal ?? null,
        record.deduction_status ?? null,
        record.category ?? null,
        Boolean(record.auto_retry_attempted),
        Number(record.auto_retry_count || 0),
        record.resolution_status ?? null,
        record.action_hint ?? null
      ]
    );
  } catch (err: any) {
    console.warn('[ErrorLog] Gagal simpan log error ke DB:', err?.message || String(err));
  }
}

function recordAutoResolvedEvent(params: {
  route: string;
  source?: 'backend' | 'reconciler' | 'frontend';
  step?: string;
  userId?: string;
  userName?: string;
  jobId?: string;
  code?: string;
  category: StudioErrorCategory;
  autoRetryCount: number;
  detail: string;
  deductionStatus?: string;
}): void {
  const refId = `AUTO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  void persistErrorLog({
    id: crypto.randomUUID(),
    ref_id: refId,
    source: params.source || 'backend',
    route: params.route,
    step: params.step || null,
    creator_id: params.userId || null,
    user_name: params.userName || null,
    job_id: params.jobId || null,
    http_status: 200,
    code: params.code || 'AUTO_RESOLVED',
    error_user: null,
    error_internal: scrubSensitiveText(params.detail),
    deduction_status: params.deductionStatus || 'single_charge_ok',
    category: params.category,
    auto_retry_attempted: true,
    auto_retry_count: params.autoRetryCount,
    resolution_status: 'resolved_auto',
    action_hint: 'Dipulihkan otomatis lewat retry tanpa beban kredit ganda.',
    created_at: new Date().toISOString()
  });
}

function sanitizeStudioError(params: {
  route: string;
  source?: 'backend' | 'reconciler' | 'frontend';
  step?: string;
  userId?: string;
  userName?: string;
  jobId?: string;
  style?: string;
  action?: string;
  status: number;
  rawBody?: unknown;
  error?: unknown;
  refunded?: boolean;
  deductionStatus?: string;
  skipTelegram?: boolean;
  autoRetryAttempted?: boolean;
  autoRetryCount?: number;
  retryOutcome?: string;
}): {
  httpStatus: number;
  body: { error: string; code: string; refId: string; refunded: boolean };
  rawError: string;
  category: StudioErrorCategory;
} {
  const refId = `ERR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const rawText = scrubSensitiveText(
    params.rawBody ?? (params.error as any)?.message ?? params.error ?? ''
  );
  const lower = rawText.toLowerCase();

  let httpStatus = params.status >= 400 && params.status < 600 ? params.status : 502;
  let code = 'STUDIO_ERROR';
  let userMessage =
    'Terjadi kendala saat memproses permintaan. Tunggu beberapa menit lalu coba lagi.';

  const looksLikeProviderFailure =
    httpStatus >= 500 ||
    lower.includes('flow2api') ||
    lower.includes('keeps-api') ||
    lower.includes('stream error') ||
    lower.includes('econnrefused') ||
    lower.includes('timeout') ||
    lower.includes('quota') ||
    lower.includes('没有可用') ||
    (lower.includes('token') &&
      (lower.includes('exhaust') ||
        lower.includes('cooldown') ||
        lower.includes('disable') ||
        lower.includes('pool')));

  if (httpStatus === 402 || lower.includes('insufficient')) {
    httpStatus = 402;
    code = 'INSUFFICIENT_CREDITS';
    userMessage = 'Token kamu tidak cukup untuk membuat video ini.';
  } else if (httpStatus === 401 || lower.includes('sso_token_expired')) {
    httpStatus = 401;
    code = 'SSO_TOKEN_EXPIRED';
    userMessage = 'Sesi kamu sudah berakhir. Silakan masuk lagi.';
  } else if (httpStatus === 429 || lower.includes('rate limit') || lower.includes('too many')) {
    httpStatus = 429;
    code = 'RATE_LIMITED';
    userMessage = 'Server sedang ramai. Tunggu sebentar lalu coba lagi.';
  } else if (lower.includes('safety') || lower.includes('policy') || lower.includes('content')) {
    httpStatus = 400;
    code = 'SAFETY_REJECTED';
    userMessage =
      'Ide atau prompt belum bisa diproses. Coba ubah sedikit ceritanya lalu generate ulang.';
  } else if (looksLikeProviderFailure) {
    httpStatus = httpStatus >= 500 ? httpStatus : 502;
    code = 'PROVIDER_UNAVAILABLE';
    userMessage = 'Video gagal dibuat untuk sementara. Tunggu beberapa menit lalu coba lagi.';
  } else if (httpStatus === 400 || httpStatus === 422) {
    httpStatus = 400;
    code = 'VALIDATION_ERROR';
    userMessage = 'Data belum lengkap atau tidak valid. Cek lagi input kamu lalu coba lagi.';
  }

  const refunded = Boolean(params.refunded);
  if (refunded && code !== 'INSUFFICIENT_CREDITS') {
    userMessage = `${userMessage} Token kamu otomatis dikembalikan.`;
  }

  const source = params.source || 'backend';
  const classification = classifyStudioError({
    status: httpStatus,
    rawText,
    source
  });
  const isNormalInsufficientCredits = code === 'INSUFFICIENT_CREDITS';
  const shouldSkipTelegram = Boolean(params.skipTelegram) || isNormalInsufficientCredits;
  const telegramConfigured = Boolean(
    (process.env.TELEGRAM_BOT_TOKEN || '').trim() &&
      (process.env.TELEGRAM_CHAT_ID || '').trim()
  );
  const resolutionStatus: ErrorResolutionStatus = isNormalInsufficientCredits
    ? 'user_action_required'
    : shouldSkipTelegram || !telegramConfigured
    ? 'telegram_skipped_no_env'
    : 'escalated_telegram';
  const autoRetryAttempted = Boolean(params.autoRetryAttempted);
  const autoRetryCount = Number(params.autoRetryCount || 0);

  const entry: AdminDiagnosticEntry = {
    timestamp: new Date().toISOString(),
    refId,
    route: params.route,
    userId: params.userId,
    jobId: params.jobId,
    httpStatus,
    code,
    rawError: rawText,
    deductionStatus: params.deductionStatus
  };
  ADMIN_DIAGNOSTICS_BUFFER.unshift(entry);
  if (ADMIN_DIAGNOSTICS_BUFFER.length > 100) {
    ADMIN_DIAGNOSTICS_BUFFER.length = 100;
  }
  console.error(
    `[Studio Error] ${entry.refId} route=${entry.route} cat=${classification.category} retry=${autoRetryCount} res=${resolutionStatus} user=${entry.userId || '-'} job=${entry.jobId || '-'} status=${entry.httpStatus} code=${entry.code} detail=${entry.rawError}`
  );

  void persistErrorLog({
    id: crypto.randomUUID(),
    ref_id: refId,
    source,
    route: params.route,
    step: params.step || null,
    creator_id: params.userId || null,
    user_name: params.userName || null,
    job_id: params.jobId || null,
    http_status: httpStatus,
    code,
    error_user: userMessage,
    error_internal: rawText,
    deduction_status: params.deductionStatus || null,
    category: classification.category,
    auto_retry_attempted: autoRetryAttempted,
    auto_retry_count: autoRetryCount,
    resolution_status: resolutionStatus,
    action_hint: classification.actionHint,
    created_at: entry.timestamp
  });

  if (!shouldSkipTelegram) {
    void sendAdminTelegramAlert({
      refId,
      source,
      route: params.route,
      step: params.step,
      creatorId: params.userId,
      userName: params.userName,
      jobId: params.jobId,
      style: params.style,
      action: params.action,
      httpStatus,
      code,
      category: classification.category,
      autoRetryAttempted,
      autoRetryCount,
      retryOutcome: params.retryOutcome,
      actionHint: classification.actionHint,
      errorInternal: rawText,
      deductionStatus: params.deductionStatus,
      refunded
    });
  }

  return {
    httpStatus,
    body: {
      error: userMessage,
      code,
      refId,
      refunded
    },
    rawError: rawText,
    category: classification.category
  };
}

// In-memory credit fallback ONLY when DATABASE_URL is absent (local tests)
const memCreditAccounts = new Map<string, number>();
const memCreditLedger = new Map<
  string,
  { id: string; userId: string; idempotencyKey: string; jobId: string; cost: number; status: string; refunded: boolean; createdAt?: number }
>();

async function fetchPortalCreditsBalance(userId: string): Promise<{
  credits: number;
  is_unlimited?: boolean;
  is_admin?: boolean;
}> {
  const res = await fetch(
    `${QIZA_PORTAL_URL}/api/internal/credits/balance?user_id=${encodeURIComponent(userId)}`,
    {
      method: 'GET',
      headers: { 'X-Qiza-Service-Secret': getPortalInternalSecret() },
      signal: AbortSignal.timeout(5000)
    }
  );
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok) {
    throw new Error(data?.error || `Portal balance HTTP ${res.status}`);
  }
  return {
    credits: Number(data.credits ?? 0),
    is_unlimited: typeof data.is_unlimited === 'boolean' ? data.is_unlimited : undefined,
    is_admin: typeof data.is_admin === 'boolean' ? data.is_admin : undefined
  };
}

async function callPortalCreditsDeduct(params: {
  userId: string;
  amount: number;
  referenceId: string;
  description: string;
}): Promise<{ ok: boolean; balance: number; insufficient?: boolean }> {
  const res = await fetch(`${QIZA_PORTAL_URL}/api/internal/credits/deduct`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Qiza-Service-Secret': getPortalInternalSecret()
    },
    body: JSON.stringify({
      user_id: params.userId,
      app_slug: APP_SLUG,
      amount: params.amount,
      reference_id: params.referenceId,
      description: params.description
    }),
    signal: AbortSignal.timeout(5000)
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (res.status === 402) {
    return { ok: false, balance: Number(data.balance ?? 0), insufficient: true };
  }
  if (!res.ok || data.success !== true) {
    throw new Error(data?.error || `Portal deduct HTTP ${res.status}`);
  }
  return { ok: true, balance: Number(data.balance ?? 0) };
}

async function callPortalCreditsRefund(params: {
  userId: string;
  amount: number;
  referenceId: string;
  originalReferenceId: string;
  reason: string;
}): Promise<{ ok: boolean; balance: number }> {
  const res = await fetch(`${QIZA_PORTAL_URL}/api/internal/credits/refund`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Qiza-Service-Secret': getPortalInternalSecret()
    },
    body: JSON.stringify({
      user_id: params.userId,
      app_slug: APP_SLUG,
      amount: params.amount,
      reference_id: params.referenceId,
      original_reference_id: params.originalReferenceId,
      reason: params.reason
    }),
    signal: AbortSignal.timeout(5000)
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (!res.ok || data.success !== true) {
    throw new Error(data?.error || `Portal refund HTTP ${res.status}`);
  }
  return { ok: true, balance: Number(data.balance ?? 0) };
}

async function ensureCreditAccount(userId: string, initialCredits: number): Promise<number> {
  if (isPortalCreditsEnabled()) {
    const portalBal = await fetchPortalCreditsBalance(userId);
    return portalBal.credits;
  }
  const safeInitial = Math.max(0, Math.floor(Number(initialCredits || 0)));
  if (!pool) {
    if (!memCreditAccounts.has(userId)) {
      memCreditAccounts.set(userId, safeInitial);
    }
    return memCreditAccounts.get(userId) ?? 0;
  }
  await pool.query(
    `INSERT INTO qiza_animasi_credit_accounts (user_id, balance)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, safeInitial]
  );
  const res = await pool.query(
    `SELECT balance FROM qiza_animasi_credit_accounts WHERE user_id = $1`,
    [userId]
  );
  return Number(res.rows[0]?.balance ?? 0);
}

async function deductCreditsAtomic(params: {
  userId: string;
  initialCredits: number;
  cost: number;
  idempotencyKey: string;
  isUnlimited?: boolean;
}): Promise<{
  ok: boolean;
  ledgerId: string;
  balanceAfter: number;
  alreadyExists?: boolean;
  existingJobId?: string;
  unlimitedBypass?: boolean;
}> {
  const cost = Math.max(0, Math.floor(params.cost));
  const currentBalance = await ensureCreditAccount(params.userId, params.initialCredits).catch(
    () => Math.max(0, Math.floor(Number(params.initialCredits || 0)))
  );

  if (params.isUnlimited) {
    if (!pool) {
      for (const row of memCreditLedger.values()) {
        if (row.idempotencyKey === params.idempotencyKey) {
          return {
            ok: true,
            ledgerId: row.id,
            balanceAfter: currentBalance,
            alreadyExists: true,
            existingJobId: row.jobId,
            unlimitedBypass: true
          };
        }
      }
      const ledgerId = crypto.randomUUID();
      memCreditLedger.set(ledgerId, {
        id: ledgerId,
        userId: params.userId,
        idempotencyKey: params.idempotencyKey,
        jobId: '',
        cost: 0,
        status: 'unlimited_bypass',
        refunded: false,
        createdAt: Date.now()
      });
      return {
        ok: true,
        ledgerId,
        balanceAfter: currentBalance,
        unlimitedBypass: true
      };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query(
        `SELECT id, job_id FROM qiza_animasi_credit_ledger WHERE idempotency_key = $1`,
        [params.idempotencyKey]
      );
      const bal = await client.query(
        `SELECT balance FROM qiza_animasi_credit_accounts WHERE user_id = $1`,
        [params.userId]
      );
      const balanceAfter = Number(bal.rows[0]?.balance ?? currentBalance);
      if (existing.rows.length > 0) {
        await client.query('COMMIT');
        return {
          ok: true,
          ledgerId: existing.rows[0].id,
          balanceAfter,
          alreadyExists: true,
          existingJobId: existing.rows[0].job_id || undefined,
          unlimitedBypass: true
        };
      }
      const ledgerId = crypto.randomUUID();
      await client.query(
        `INSERT INTO qiza_animasi_credit_ledger (id, user_id, idempotency_key, cost, status, refunded)
         VALUES ($1, $2, $3, 0, 'unlimited_bypass', FALSE)`,
        [ledgerId, params.userId, params.idempotencyKey]
      );
      await client.query('COMMIT');
      return { ok: true, ledgerId, balanceAfter, unlimitedBypass: true };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  if (!pool) {
    if (isPortalCreditsEnabled()) {
      const existing = Array.from(memCreditLedger.values()).find(
        (r) => r.idempotencyKey === params.idempotencyKey
      );
      if (existing) {
        const bal = await fetchPortalCreditsBalance(params.userId).catch(() => ({ credits: currentBalance }));
        return {
          ok: true,
          ledgerId: existing.id,
          balanceAfter: bal.credits,
          alreadyExists: true,
          existingJobId: existing.jobId
        };
      }
      const portalRes = await callPortalCreditsDeduct({
        userId: params.userId,
        amount: cost,
        referenceId: `deduct:${params.idempotencyKey}`,
        description: `Pemakaian Animasi AI (${cost} Kredit)`
      });
      if (!portalRes.ok) {
        return { ok: false, ledgerId: '', balanceAfter: portalRes.balance };
      }
      const ledgerId = crypto.randomUUID();
      memCreditLedger.set(ledgerId, {
        id: ledgerId,
        userId: params.userId,
        idempotencyKey: params.idempotencyKey,
        jobId: '',
        cost,
        status: 'deducted',
        refunded: false
      });
      return { ok: true, ledgerId, balanceAfter: portalRes.balance };
    }

    for (const row of memCreditLedger.values()) {
      if (row.idempotencyKey === params.idempotencyKey) {
        return {
          ok: true,
          ledgerId: row.id,
          balanceAfter: memCreditAccounts.get(params.userId) ?? 0,
          alreadyExists: true,
          existingJobId: row.jobId
        };
      }
    }
    const curr = memCreditAccounts.get(params.userId) ?? 0;
    if (curr < cost) {
      return { ok: false, ledgerId: '', balanceAfter: curr };
    }
    const nextBalance = curr - cost;
    memCreditAccounts.set(params.userId, nextBalance);
    const ledgerId = crypto.randomUUID();
    memCreditLedger.set(ledgerId, {
      id: ledgerId,
      userId: params.userId,
      idempotencyKey: params.idempotencyKey,
      jobId: '',
      cost,
      status: 'deducted',
      refunded: false
    });
    return { ok: true, ledgerId, balanceAfter: nextBalance };
  }

  if (isPortalCreditsEnabled()) {
    const existingRes = await pool.query(
      `SELECT id, job_id FROM qiza_animasi_credit_ledger WHERE idempotency_key = $1`,
      [params.idempotencyKey]
    );
    if (existingRes.rows.length > 0) {
      const bal = await fetchPortalCreditsBalance(params.userId).catch(() => ({ credits: currentBalance }));
      return {
        ok: true,
        ledgerId: existingRes.rows[0].id,
        balanceAfter: bal.credits,
        alreadyExists: true,
        existingJobId: existingRes.rows[0].job_id || undefined
      };
    }
    const portalRes = await callPortalCreditsDeduct({
      userId: params.userId,
      amount: cost,
      referenceId: `deduct:${params.idempotencyKey}`,
      description: `Pemakaian Animasi AI (${cost} Kredit)`
    });
    if (!portalRes.ok) {
      return { ok: false, ledgerId: '', balanceAfter: portalRes.balance };
    }
    const ledgerId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO qiza_animasi_credit_ledger (id, user_id, idempotency_key, cost, status, refunded)
       VALUES ($1, $2, $3, $4, 'deducted', FALSE)`,
      [ledgerId, params.userId, params.idempotencyKey, cost]
    );
    return { ok: true, ledgerId, balanceAfter: portalRes.balance };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT id, job_id, cost, status FROM qiza_animasi_credit_ledger WHERE idempotency_key = $1`,
      [params.idempotencyKey]
    );
    if (existing.rows.length > 0) {
      const bal = await client.query(
        `SELECT balance FROM qiza_animasi_credit_accounts WHERE user_id = $1`,
        [params.userId]
      );
      await client.query('COMMIT');
      return {
        ok: true,
        ledgerId: existing.rows[0].id,
        balanceAfter: Number(bal.rows[0]?.balance ?? 0),
        alreadyExists: true,
        existingJobId: existing.rows[0].job_id || undefined
      };
    }

    const updated = await client.query(
      `UPDATE qiza_animasi_credit_accounts
       SET balance = balance - $2, updated_at = NOW()
       WHERE user_id = $1 AND balance >= $2
       RETURNING balance`,
      [params.userId, cost]
    );
    if (updated.rows.length === 0) {
      const bal = await client.query(
        `SELECT balance FROM qiza_animasi_credit_accounts WHERE user_id = $1`,
        [params.userId]
      );
      await client.query('ROLLBACK');
      return {
        ok: false,
        ledgerId: '',
        balanceAfter: Number(bal.rows[0]?.balance ?? 0)
      };
    }

    const ledgerId = crypto.randomUUID();
    await client.query(
      `INSERT INTO qiza_animasi_credit_ledger (id, user_id, idempotency_key, cost, status, refunded)
       VALUES ($1, $2, $3, $4, 'deducted', FALSE)`,
      [ledgerId, params.userId, params.idempotencyKey, cost]
    );
    await client.query('COMMIT');
    return {
      ok: true,
      ledgerId,
      balanceAfter: Number(updated.rows[0].balance)
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function attachJobIdToLedger(ledgerId: string, jobId: string): Promise<void> {
  if (!ledgerId || !jobId) return;
  if (!pool) {
    const row = memCreditLedger.get(ledgerId);
    if (row) row.jobId = jobId;
    return;
  }
  await pool.query(
    `UPDATE qiza_animasi_credit_ledger SET job_id = $2, updated_at = NOW() WHERE id = $1`,
    [ledgerId, jobId]
  );
}

async function refundLedgerOnce(params: {
  userId: string;
  ledgerId?: string;
  jobId?: string;
  refId?: string;
}): Promise<{ refunded: boolean; balanceAfter: number; refundPending?: boolean }> {
  if (isPortalCreditsEnabled()) {
    if (!pool) {
      for (const row of memCreditLedger.values()) {
        const matches =
          (params.ledgerId && row.id === params.ledgerId) ||
          (params.jobId && row.userId === params.userId && row.jobId === params.jobId);
        if (matches) {
          if (row.refunded || row.status === 'unlimited_bypass' || row.cost <= 0) {
            return { refunded: false, balanceAfter: 0 };
          }
          try {
            const pRef = await callPortalCreditsRefund({
              userId: params.userId,
              amount: row.cost,
              referenceId: `refund:${row.id}`,
              originalReferenceId: `deduct:${row.idempotencyKey}`,
              reason: `Pengembalian otomatis gagal render (${params.jobId || row.id})`
            });
            row.refunded = true;
            row.status = 'refunded';
            return { refunded: true, balanceAfter: pRef.balance };
          } catch (err: any) {
            row.status = 'refund_pending';
            void sendAdminTelegramAlert({
              refId: params.refId || `ERR-RFND-${row.id.slice(0, 6).toUpperCase()}`,
              source: 'backend',
              route: 'PORTAL_REFUND',
              creatorId: params.userId,
              jobId: params.jobId || row.jobId,
              httpStatus: 502,
              code: 'PORTAL_REFUND_PENDING',
              errorInternal: `Portal refund gagal, masuk antrean refund_pending: ${err?.message || err}`,
              deductionStatus: 'refund_pending',
              refunded: false
            });
            return { refunded: false, balanceAfter: 0, refundPending: true };
          }
        }
      }
      return { refunded: false, balanceAfter: 0 };
    }

    const findRes = params.ledgerId
      ? await pool.query(
          `SELECT id, idempotency_key, job_id, cost, status, refunded
           FROM qiza_animasi_credit_ledger WHERE id = $1 LIMIT 1`,
          [params.ledgerId]
        )
      : await pool.query(
          `SELECT id, idempotency_key, job_id, cost, status, refunded
           FROM qiza_animasi_credit_ledger WHERE user_id = $1 AND job_id = $2 LIMIT 1`,
          [params.userId, params.jobId || '']
        );
    const row = findRes.rows[0];
    if (!row || row.refunded || row.status === 'unlimited_bypass' || Number(row.cost || 0) <= 0) {
      return { refunded: false, balanceAfter: 0 };
    }
    const cost = Number(row.cost);
    try {
      const pRef = await callPortalCreditsRefund({
        userId: params.userId,
        amount: cost,
        referenceId: `refund:${row.id}`,
        originalReferenceId: `deduct:${row.idempotency_key}`,
        reason: `Pengembalian otomatis gagal render (${params.jobId || row.job_id || row.id})`
      });
      await pool.query(
        `UPDATE qiza_animasi_credit_ledger
         SET refunded = TRUE, status = 'refunded', ref_id = COALESCE($2, ref_id), updated_at = NOW()
         WHERE id = $1`,
        [row.id, params.refId || null]
      );
      return { refunded: true, balanceAfter: pRef.balance };
    } catch (err: any) {
      await pool.query(
        `UPDATE qiza_animasi_credit_ledger
         SET status = 'refund_pending', ref_id = COALESCE($2, ref_id), updated_at = NOW()
         WHERE id = $1 AND refunded = FALSE`,
        [row.id, params.refId || null]
      );
      void sendAdminTelegramAlert({
        refId: params.refId || `ERR-RFND-${String(row.id).slice(0, 6).toUpperCase()}`,
        source: 'backend',
        route: 'PORTAL_REFUND',
        creatorId: params.userId,
        jobId: params.jobId || row.job_id || undefined,
        httpStatus: 502,
        code: 'PORTAL_REFUND_PENDING',
        errorInternal: `Portal refund gagal, masuk antrean refund_pending: ${err?.message || err}`,
        deductionStatus: 'refund_pending',
        refunded: false
      });
      return { refunded: false, balanceAfter: 0, refundPending: true };
    }
  }

  if (!pool) {
    for (const row of memCreditLedger.values()) {
      const matches =
        (params.ledgerId && row.id === params.ledgerId) ||
        (params.jobId && row.userId === params.userId && row.jobId === params.jobId);
      if (matches) {
        if (row.refunded || row.status === 'unlimited_bypass') {
          return { refunded: false, balanceAfter: memCreditAccounts.get(params.userId) ?? 0 };
        }
        row.refunded = true;
        row.status = 'refunded';
        const nextBal = (memCreditAccounts.get(params.userId) ?? 0) + row.cost;
        memCreditAccounts.set(params.userId, nextBal);
        return { refunded: row.cost > 0, balanceAfter: nextBal };
      }
    }
    return { refunded: false, balanceAfter: memCreditAccounts.get(params.userId) ?? 0 };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ledgerUpdate = params.ledgerId
      ? await client.query(
          `UPDATE qiza_animasi_credit_ledger
           SET refunded = TRUE, status = 'refunded', ref_id = COALESCE($2, ref_id), updated_at = NOW()
           WHERE id = $1 AND refunded = FALSE AND status <> 'unlimited_bypass'
           RETURNING cost`,
          [params.ledgerId, params.refId || null]
        )
      : await client.query(
          `UPDATE qiza_animasi_credit_ledger
           SET refunded = TRUE, status = 'refunded', ref_id = COALESCE($3, ref_id), updated_at = NOW()
           WHERE user_id = $1 AND job_id = $2 AND refunded = FALSE AND status <> 'unlimited_bypass'
           RETURNING cost`,
          [params.userId, params.jobId || '', params.refId || null]
        );

    if (ledgerUpdate.rows.length === 0) {
      const bal = await client.query(
        `SELECT balance FROM qiza_animasi_credit_accounts WHERE user_id = $1`,
        [params.userId]
      );
      await client.query('COMMIT');
      return { refunded: false, balanceAfter: Number(bal.rows[0]?.balance ?? 0) };
    }

    const refundAmount = Number(ledgerUpdate.rows[0].cost || 0);
    const accUpdate = await client.query(
      `UPDATE qiza_animasi_credit_accounts
       SET balance = balance + $2, updated_at = NOW()
       WHERE user_id = $1
       RETURNING balance`,
      [params.userId, refundAmount]
    );
    await client.query('COMMIT');
    return {
      refunded: refundAmount > 0,
      balanceAfter: Number(accUpdate.rows[0]?.balance ?? 0)
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

type StyleProfileKey =
  | 'cartoon3d'
  | 'adventureAnime'
  | 'claymation'
  | 'watercolorStorybook'
  | 'lego'
  | 'roblox'
  | 'minecraft'
  | 'default';

const STYLE_RENDER_PROFILES: Record<Exclude<StyleProfileKey, 'default'>, string> = {
  cartoon3d:
    'Pixar-inspired 3D feature animation, soft global illumination, subsurface skin scattering, tactile fabric textures, expressive facial animation, shallow depth of field',
  adventureAnime:
    'Studio Ghibli and theatrical 2D anime style, hand-painted gouache backgrounds, crisp cel-shaded characters, golden volumetric sunbeams, vibrant sky palette',
  claymation:
    'Handcrafted Aardman-style stop-motion claymation, subtle fingerprint textures on matte polymer clay, miniature studio key lighting, charming physical depth',
  watercolorStorybook:
    'Hand-painted watercolor and fine ink storybook animation, textured cold-press cotton paper grain, gentle luminous pigment washes, warm nostalgic lighting',
  lego:
    'Stop-motion interlocking plastic brick miniature world, round-stud glossy ABS bricks, C-hand blocky minifigures, tilt-shift macro lens, warm studio lighting',
  roblox:
    'Smooth glossy 3D blocky online-game avatar world, rounded-rectangular plastic limbs, clean decal styling, vibrant obstacle-course and city-map geometry, crisp game-engine shaders and daylight skybox',
  minecraft:
    'Cubic voxel 3D pixel-art sandbox game world, hard-edged square blocks with crisp 16x16 pixel textures, flat-sided square-headed characters with hinged blocky limbs, stepped voxel terrain and square clouds, bright sunlight with block-corner ambient occlusion'
};

const DEFAULT_STYLE_RENDER_PROFILE =
  'High-craft theatrical 3D and 2D hybrid family animation, warm cinematic global illumination, expressive character silhouette, rich surface textures, shallow depth of field';

function resolveStyleKey(styleInput: string): StyleProfileKey {
  const s = styleInput.toLowerCase().trim();
  if (s === 'roblox' || s.includes('roblox')) {
    return 'roblox';
  }
  if (s === 'minecraft' || s.includes('minecraft') || s.includes('voxel')) {
    return 'minecraft';
  }
  if (
    s === 'lego' ||
    s === 'toyblocks' ||
    s === 'toy_brick' ||
    s.includes('lego') ||
    s.includes('toy brick') ||
    s.includes('brick') ||
    s.includes('balok')
  ) {
    return 'lego';
  }
  if (s === 'adventureanime' || s.includes('anime') || s.includes('ghibli')) {
    return 'adventureAnime';
  }
  if (s === 'claymation' || s.includes('clay') || s.includes('stop-motion')) {
    return 'claymation';
  }
  if (s === 'watercolorstorybook' || s.includes('watercolor') || s.includes('cat air') || s.includes('dongeng')) {
    return 'watercolorStorybook';
  }
  if (s === 'cartoon3d' || s.includes('pixar') || s.includes('kartun 3d') || s.includes('3d')) {
    return 'cartoon3d';
  }
  return 'default';
}

function resolveStyleRenderProfile(styleInput: string): string {
  const key = resolveStyleKey(styleInput);
  if (key === 'default') return DEFAULT_STYLE_RENDER_PROFILE;
  return STYLE_RENDER_PROFILES[key];
}

function isBlockyGameOrToyStyle(key: StyleProfileKey): boolean {
  return key === 'lego' || key === 'roblox' || key === 'minecraft';
}

function getStyleFaceDirective(styleKey: StyleProfileKey, facelessCharacter: boolean): string {
  if (styleKey === 'lego') {
    return facelessCharacter
      ? 'smooth solid matte cylindrical minifigure head, rear or three-quarter side framing, zero indented face details'
      : 'crisp printed minifigure expression with warm dot cartoon eyes and highlights, neat brows, and expressive mouth printed flat on cylindrical plastic head; no blank heads';
  }
  if (styleKey === 'roblox') {
    return facelessCharacter
      ? 'smooth solid matte blocky avatar head, rear or three-quarter side framing, zero sunken sockets or facial grooves'
      : 'crisp clean 2D decal game-avatar face with bright expressive cartoon eyes, neat brows, and lively mouth printed smoothly on head surface; no blank heads';
  }
  if (styleKey === 'minecraft') {
    return facelessCharacter
      ? 'solid flat-colored voxel cube head matching pixel-art textures, rear or three-quarter side framing'
      : 'crisp flat pixel-art eyes, brows, and expression mapped onto the square front face of the voxel head matching the pixel grid; never realistic 3D eyes';
  }
  return facelessCharacter ? FACELESS_CHARACTER_DIRECTIVE : NORMAL_FACE_DIRECTIVE;
}

function getStyleMotionHint(styleKey: StyleProfileKey): string {
  if (styleKey === 'lego') return 'Motion: crisp subtle stop-motion miniature rhythm.';
  if (styleKey === 'roblox')
    return 'Motion: bouncy playful game-avatar movement. Clean frame with no UI text or HUD.';
  if (styleKey === 'minecraft')
    return 'Motion: crisp blocky hinged-arm voxel movement. Clean frame with no UI text or HUD.';
  return '';
}

function sanitizeBrandTrademarks(text: string): string {
  return String(text || '')
    .replace(/\blego\b/gi, 'interlocking plastic brick')
    .replace(/\broblox\b/gi, 'blocky game-avatar')
    .replace(/\bminecraft\b/gi, 'cubic voxel')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHumanSkinShadingTerms(text: string): string {
  return String(text || '')
    .replace(/\b(Pixar-inspired\s+3D\s+feature\s+animation|subsurface\s+skin\s+scattering|smooth\s+subsurface\s+skin|realistic\s+3D\s+skin|human\s+skin\s+pores|3D\s+Pixar)\b/gi, '')
    .replace(/\s*,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

type VoiceSpeechMode = 'on_screen_lip_sync' | 'off_screen_narration' | 'instrumental';

interface VoiceAcousticProfile {
  speechMode: VoiceSpeechMode;
  signature: string;
}

const FACELESS_CHARACTER_DIRECTIVE =
  'clean minimalist stylized silhouette design, smooth matte wooden-peg or flat-2D featureless head with zero eye-socket depressions, zero nose bridge, zero mouth slit, using rear, three-quarter side, or over-the-shoulder framing to keep the silhouette natural and warm';

const NORMAL_FACE_DIRECTIVE =
  'all visible characters have clear warm expressive eyes with distinct pupils and catchlights, natural eyebrows, natural expressive mouth, and relaxed lively posture; never blank faces, empty eye sockets, mannequin stares, or arms glued rigidly to sides';

const NO_MUSIC_DIRECTIVE =
  'AUDIO RULE: Zero background music, piano, underscore, jingle, sting, slide whistle, electrical hum, or static buzz; crisp room and action Foley only.';

const VOICE_LOCK_DIRECTIVE =
  'same speaker voice, age, gender, pitch, close-mic timbre across all scenes';

const VOICE_ACOUSTIC_PROFILES: Record<string, VoiceAcousticProfile> = {
  anak_ceria: {
    speechMode: 'on_screen_lip_sync',
    signature: `7-year-old Indonesian child voice, bright medium-high pitch, playful diction, ${VOICE_LOCK_DIRECTIVE}`
  },
  kakak_petualang: {
    speechMode: 'on_screen_lip_sync',
    signature: `14-year-old Indonesian male teen voice, warm mid-range pitch, enthusiastic tone, ${VOICE_LOCK_DIRECTIVE}`
  },
  narator_dongeng: {
    speechMode: 'off_screen_narration',
    signature: `30-year-old female Indonesian storyteller voice, calm mid-low pitch, gentle narration, ${VOICE_LOCK_DIRECTIVE}`
  },
  robot_lucu: {
    speechMode: 'on_screen_lip_sync',
    signature: `cute high-pitched animated robot mascot voice in Indonesian, crisp playful timbre, ${VOICE_LOCK_DIRECTIVE}`
  },
  profesor_bijak: {
    speechMode: 'on_screen_lip_sync',
    signature: `50-year-old male Indonesian mentor voice, warm mid-low pitch, steady encouraging cadence, ${VOICE_LOCK_DIRECTIVE}`
  },
  adult_neutral: {
    speechMode: 'on_screen_lip_sync',
    signature: `warm natural adult Indonesian voice, clear mid-range pitch, grounded conversational cadence, ${VOICE_LOCK_DIRECTIVE}`
  },
  musik_sfx_saja: {
    speechMode: 'instrumental',
    signature: ''
  }
};

function enforceMaxPromptLength(prompt: string, maxChars = 1600): string {
  const normalized = prompt.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;
  const sliced = normalized.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const safeEnd = lastSpace > maxChars * 0.7 ? lastSpace : maxChars - 1;
  const trimmed = sliced
    .slice(0, safeEnd)
    .replace(/[,;:\s]+$/, '')
    .replace(/\b(with|or|and|to|of|the|a|an|in|on|at|toward|from|for|by|as)$/i, '')
    .replace(/[,;:\s]+$/, '')
    .trim();
  return trimmed ? `${trimmed}.` : `${sliced.slice(0, safeEnd).trim()}.`;
}

function stripFacialFeatureTerms(input: string): string {
  return input
    .replace(/\b(big|large|wide|sparkling|expressive|round|dark|brown|blue|green|cute|bright|shiny|little|small)?\s*(dark\s+brown|light\s+brown|expressive|bright)?\s*(eyes|eye|pupils|pupil|eyebrows|eyebrow|eyelashes|eyelash|nose|noses|mouth|mouths|lips|lip|teeth|smile|smiles|smiling\s+face|smiling|grin|grinning|wink|winking|blinking|blink)\b/gi, '')
    .replace(/\b(expressive\s+facial\s+animation|facial\s+expressions?|natural\s+on-screen\s+lip-sync|on-screen\s+lip-sync|lip-sync|lip\s+sync)\b/gi, '')
    .replace(/\s*,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .trim();
}

function stripMusicTerms(text: string): string {
  return String(text || '')
    .replace(
      /\b(absolute\s+absence\s+of\s+background\s+music|absolute\s+absence\s+of\s+music|absolutely\s+no\s+background\s+music|absolutely\s+no\s+music|zero\s+background\s+music|zero\s+music|no\s+background\s+music|no\s+bgm|no\s+music|background\s+music|musical\s+score|musical\s+sting|suspense\s+drone|ambient\s+drone|slide\s+whistle|drum\s+beats?|music\s+beats?|background\s+beats?|rhythmic\s+beats?|bgm|music|musical|soundtrack|score|orchestra|orchestral|melody|melodic|song|songs|singing|jingle|lullaby|nasheed|humming|whistling|whistle|sting|stings|chime|chimes|bell|bells|piano|guitar|ukulele|violin|strings|flute|harp|drums|drumbeat|percussion|rhythm|rhythmic|synth|synthesizer|instrumental|upbeat|tune|tunes|acoustic)\b/gi,
      ''
    )
    .replace(/\b(absolute\s+absence\s+of|absolutely\s+no|and|with|plus|or)\s*(?=[,.;:!?]|$)/gi, '')
    .replace(/\s*,\s*,+/g, ',')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:]+|[\s,.;:]+$/g, '')
    .trim();
}

function stripBuzzAndDroneSfx(sfxText: string, userIdea = ''): string {
  const ideaAllowsBuzz = /\b(listrik|electric|neon|lampu\s+rusak|dengung|buzz|static|drone|mesin)\b/i.test(userIdea);
  let out = String(sfxText || '');
  if (!ideaAllowsBuzz) {
    out = out
      .replace(
        /\b(distant\s+)?(faint\s+)?(ambient\s+)?(flickering\s+)?(fluorescent\s+)?(light\s+)?(electrical\s+|static\s+|quiet\s+|ambient\s+)?(buzzing|buzz|humming|hum|drone)\b/gi,
        ''
      )
      .replace(/\b(of\s+a\s+flickering\s+fluorescent\s+light|and\s+absolute\s+silence\s+otherwise)\b/gi, '');
  }
  return out
    .replace(/\s*,\s*,+/g, ',')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:]+|[\s,.;:]+$/g, '')
    .trim();
}

const ANTI_CLICHE_PROMPT_RULES = [
  'ANCHORING: Extract >= 1 concrete object, quirk, location, or problem directly from the user input as the core conflict; never replace it with a generic mission or adventure.',
  'SETTING CONTINUITY: Keep the exact same room lighting, architecture, and recurring props from Scene 1; never spawn random giant spiderwebs, star-void portals, or unexplained furniture unless a transition is explicitly described.',
  'CONSISTENT POV & CONCRETE PAYOFF: Maintain strictly ONE narrative POV (either 1st-person or 3rd-person) across all scenes; forbid vague fortune-cookie endings and deliver a concrete visual/story payoff in the final scene.',
  'PHRASE BLACKLIST: Never use "Yay!", "Yey!", "Ayo berpetualang!", "Seru banget!", "Kita berhasil!", "Wah keren!", "Halo teman-teman!", "Mari kita...", or direct-to-camera greetings (unless story_arc is pov_monolog). Never repeat the same exclamation opener across consecutive lines.',
  'VISUAL BLACKLIST: Forbid characters gathering center-frame to jump, clap, wave, or smile together at the camera.',
  'CONSECUTIVE SCENE CONSTRAINT: Every two adjacent scenes MUST have a different camera_shot AND a different pacing.'
].join(' ');

function sanitizeBlacklistedPhrases(text: string, allowPovGreeting = false): string {
  let out = String(text || '');
  const patterns = [
    /\byay!*/gi,
    /\byey!*/gi,
    /\bayo\s+berpetualang!*/gi,
    /\bseru\s+banget!*/gi,
    /\bkita\s+berhasil!*/gi,
    /\bwah\s+keren!*/gi,
    /\bmari\s+kita\b[^.!?\n]*/gi
  ];
  if (!allowPovGreeting) {
    patterns.push(/\bhalo\s+teman-?teman!*/gi);
  }
  for (const rx of patterns) {
    out = out.replace(rx, '');
  }
  return out
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:!-]+|[\s,.;:-]+$/g, '')
    .trim();
}

function resolveVoiceAcousticProfile(voiceInput: string): VoiceAcousticProfile {
  const v = voiceInput.toLowerCase().trim();
  if (
    v === 'musik_sfx_saja' ||
    v.includes('tanpa dialog') ||
    v.includes('musik') ||
    v.includes('sfx') ||
    v.includes('tanpa suara')
  ) {
    return VOICE_ACOUSTIC_PROFILES.musik_sfx_saja;
  }
  if (v === 'narator_dongeng' || v.includes('narator') || v.includes('dongeng')) {
    return VOICE_ACOUSTIC_PROFILES.narator_dongeng;
  }
  if (v === 'robot_lucu' || v.includes('robot') || v.includes('maskot') || v.includes('lucu')) {
    if (v.includes('anak')) {
      return VOICE_ACOUSTIC_PROFILES.anak_ceria;
    }
    return VOICE_ACOUSTIC_PROFILES.robot_lucu;
  }
  if (v === 'kakak_petualang' || v.includes('kakak') || v.includes('petualang') || v.includes('remaja')) {
    return VOICE_ACOUSTIC_PROFILES.kakak_petualang;
  }
  if (v === 'profesor_bijak' || v.includes('profesor') || v.includes('bijak')) {
    return VOICE_ACOUSTIC_PROFILES.profesor_bijak;
  }
  if (v === 'anak_ceria' || v.includes('anak') || v.includes('bocah')) {
    return VOICE_ACOUSTIC_PROFILES.anak_ceria;
  }
  return VOICE_ACOUSTIC_PROFILES.adult_neutral;
}

function cleanProseFragment(input: unknown): string {
  return String(input || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(MODE|ACT\s*\d*|SCENE\s*\d*|CHARACTER_BIBLE|WORLD_SETTING|SHOT\s*&\s*CAMERA|VISUAL\s*STYLE|ACTION|AUDIO\s*&\s*VOICE|CONTINUITY\s*RULE|FORMAT)\s*:/gi, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimDialogueForDuration(rawDialogue: string, duration: 4 | 6 | 8): string {
  const cleaned = cleanProseFragment(rawDialogue).replace(/^["'“”]+|["'“”]+$/g, '').trim();
  if (!cleaned) return '';
  const maxWords = duration === 4 ? 8 : duration === 6 ? 13 : 18;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return cleaned;
  return `${words.slice(0, maxWords).join(' ').replace(/[,:;]+$/, '')}.`;
}

type AudienceTone = 'all_ages_clean' | 'kids_workshop' | 'teen_general';
type ConcreteGenreMood =
  | 'komedi_absurd'
  | 'slice_of_life_cozy'
  | 'misteri_ringan'
  | 'action_cepat'
  | 'dokumenter_parodi'
  | 'plot_twist'
  | 'drama_singkat';
type ConcreteStoryArc =
  | 'in_medias_res'
  | 'fail_to_twist'
  | 'pov_monolog'
  | 'silent_visual'
  | 'twist_ending';
type ConcreteAudioMode =
  | 'dialog_karakter'
  | 'narator_datar'
  | 'narator_dramatis'
  | 'silent_foley';
type ConcreteMusicDirection =
  | 'none_ambient'
  | 'minimal_tension'
  | 'dry_comedy_hits'
  | 'cozy_acoustic'
  | 'dynamic_switch';

interface ResolvedStoryDna {
  audience_tone: AudienceTone;
  genre_mood: ConcreteGenreMood;
  story_arc: ConcreteStoryArc;
  audio_mode: ConcreteAudioMode;
  music_direction: ConcreteMusicDirection;
}

const SERVER_GENRES: ConcreteGenreMood[] = [
  'komedi_absurd',
  'slice_of_life_cozy',
  'misteri_ringan',
  'action_cepat',
  'dokumenter_parodi',
  'plot_twist',
  'drama_singkat'
];
const SERVER_ARCS: ConcreteStoryArc[] = [
  'in_medias_res',
  'fail_to_twist',
  'pov_monolog',
  'silent_visual',
  'twist_ending'
];
const SERVER_AUDIO_MODES: ConcreteAudioMode[] = [
  'dialog_karakter',
  'narator_datar',
  'narator_dramatis',
  'silent_foley'
];
const SERVER_MUSIC_DIRECTIONS: ConcreteMusicDirection[] = [
  'none_ambient',
  'minimal_tension',
  'dry_comedy_hits',
  'cozy_acoustic',
  'dynamic_switch'
];

function pickRandomFrom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function resolveServerStoryDna(raw: unknown, noMusic: boolean): ResolvedStoryDna {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const audience_tone: AudienceTone =
    obj.audience_tone === 'kids_workshop' || obj.audience_tone === 'teen_general'
      ? obj.audience_tone
      : 'all_ages_clean';

  const genre_mood: ConcreteGenreMood = SERVER_GENRES.includes(obj.genre_mood)
    ? obj.genre_mood
    : pickRandomFrom(SERVER_GENRES);

  const story_arc: ConcreteStoryArc = SERVER_ARCS.includes(obj.story_arc)
    ? obj.story_arc
    : pickRandomFrom(SERVER_ARCS);

  let audio_mode: ConcreteAudioMode = SERVER_AUDIO_MODES.includes(obj.audio_mode)
    ? obj.audio_mode
    : pickRandomFrom(SERVER_AUDIO_MODES);

  if (story_arc === 'silent_visual' && (!obj.audio_mode || obj.audio_mode === 'auto_vary')) {
    audio_mode = 'silent_foley';
  }

  const music_direction: ConcreteMusicDirection = noMusic
    ? 'none_ambient'
    : SERVER_MUSIC_DIRECTIONS.includes(obj.music_direction)
    ? obj.music_direction
    : pickRandomFrom(SERVER_MUSIC_DIRECTIONS);

  return {
    audience_tone,
    genre_mood,
    story_arc,
    audio_mode,
    music_direction
  };
}

const GENRE_STYLE_NOTES: Record<ConcreteGenreMood, { pacing: string; lighting: string; sfx: string }> = {
  komedi_absurd: {
    pacing: 'deadpan_pause',
    lighting: 'crisp everyday daylight with sharp comedic framing',
    sfx: 'dry room tone, abrupt object clatter, subtle cloth rustle'
  },
  slice_of_life_cozy: {
    pacing: 'quiet_observation',
    lighting: 'soft natural window light and gentle afternoon shadows',
    sfx: 'distant breeze, soft footsteps, ceramic cup tap, quiet room tone'
  },
  misteri_ringan: {
    pacing: 'slow_build',
    lighting: 'moody overcast contrast with focused practical light',
    sfx: 'subtle floorboard creak, paper rustle, soft wind draft'
  },
  action_cepat: {
    pacing: 'snappy_cut',
    lighting: 'high-clarity dynamic daylight with crisp motion',
    sfx: 'swift footsteps, air whoosh, sharp prop impact'
  },
  dokumenter_parodi: {
    pacing: 'deadpan_pause',
    lighting: 'observational handheld documentary natural light',
    sfx: 'soft room ambience, subtle microphone rustle, real-world foley'
  },
  plot_twist: {
    pacing: 'beat_drop',
    lighting: 'grounded neutral lighting shifting to focused reveal',
    sfx: 'quiet ambient hum, sudden prop thud, crisp silence'
  },
  drama_singkat: {
    pacing: 'measured_hold',
    lighting: 'natural golden-hour contrast with grounded depth',
    sfx: 'gentle ambient air, soft footsteps, subtle cloth movement'
  }
};

function resolveMusicCue(
  musicDirection: ConcreteMusicDirection,
  noMusic: boolean,
  sceneIndex = 0,
  totalScenes = 1
): string {
  if (noMusic || musicDirection === 'none_ambient') return 'none';
  const isFirst = sceneIndex === 0;
  const isLast = sceneIndex >= totalScenes - 1;
  switch (musicDirection) {
    case 'minimal_tension':
      return isFirst
        ? 'low ambient drone under silence'
        : isLast
        ? 'abrupt silence cut after tension peak'
        : 'subtle pulsing bass tick';
    case 'dry_comedy_hits':
      return isFirst
        ? 'none (dry silence before comedic mishap)'
        : isLast
        ? 'single crisp woodblock sting on punchline'
        : 'sparse dry pizzicato accent on reaction beat';
    case 'cozy_acoustic':
      return isFirst
        ? 'soft acoustic guitar harmonic intro'
        : isLast
        ? 'warm resolving acoustic chord fade'
        : 'gentle fingerpicked acoustic motif';
    case 'dynamic_switch':
      return isFirst
        ? 'light rhythmic underscore'
        : isLast
        ? 'hard drop to clean silence before final beat'
        : 'tempo shift into focused percussion pulse';
  }
}

function buildCharacterVisualDna(
  bible: unknown,
  fallbackIdea: string,
  facelessCharacter = false,
  styleInput = ''
): string {
  const styleKey = resolveStyleKey(styleInput);
  const styleFaceDirective = getStyleFaceDirective(styleKey, facelessCharacter);
  let base = '';
  if (typeof bible === 'string' && bible.trim()) {
    const cleaned = cleanProseFragment(bible);
    if (cleaned.length >= 25) base = cleaned;
  } else if (bible && typeof bible === 'object') {
    const obj = bible as Record<string, unknown>;
    const parts = Object.entries(obj)
      .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
      .map(([, v]) => cleanProseFragment(typeof v === 'object' ? JSON.stringify(v) : String(v)))
      .filter(Boolean);
    if (parts.length > 0) {
      base = parts.join(', ');
    }
  }

  if (!base) {
    if (styleKey === 'lego') {
      base = `a cylindrical-headed interlocking plastic brick minifigure inspired by "${cleanProseFragment(fallbackIdea)}", wearing painted plastic outfit and C-shaped hands`;
    } else if (styleKey === 'roblox') {
      base = `a smooth glossy rounded-rectangular blocky game avatar inspired by "${cleanProseFragment(fallbackIdea)}", wearing vibrant painted outfit`;
    } else if (styleKey === 'minecraft') {
      base = `a cubic pixel-art sandbox character with square voxel head and hinged blocky limbs inspired by "${cleanProseFragment(fallbackIdea)}"`;
    } else {
      base = facelessCharacter
        ? `a stylized minimalist character inspired by "${cleanProseFragment(fallbackIdea)}", wearing everyday layered clothing with distinct silhouette and consistent colors`
        : `a grounded character inspired by "${cleanProseFragment(fallbackIdea)}", with warm expressive eyes, natural hair, lively posture, and everyday layered clothing in consistent colors`;
    }
  }

  if (isBlockyGameOrToyStyle(styleKey)) {
    base = sanitizeBrandTrademarks(stripHumanSkinShadingTerms(base));
  }

  if (facelessCharacter) {
    const sanitized = stripFacialFeatureTerms(base)
      .replace(/\b(faceless\s+islamic\s+style\s+design|completely\s+blank\s+face\s+with\s+zero|meaning\s+completely\s+blank\s+face)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    return `${enforceMaxPromptLength(sanitized, 180)} ${styleFaceDirective}`;
  }
  return enforceMaxPromptLength(base, 220);
}

function buildWorldVisualDna(
  rawWorldSetting: unknown,
  fallbackIdea: string,
  genreMood: ConcreteGenreMood
): string {
  const cleaned = cleanProseFragment(rawWorldSetting);
  if (cleaned.length >= 20) return enforceMaxPromptLength(cleaned, 180);
  const lighting = GENRE_STYLE_NOTES[genreMood]?.lighting || 'grounded natural daylight';
  const shortIdea = cleanProseFragment(fallbackIdea).slice(0, 90);
  return `a grounded setting inspired by "${shortIdea}" with consistent props and ${lighting}`;
}

interface BuildCinematicVeoPromptParams {
  mode: 'single' | 'episode';
  duration: 4 | 6 | 8;
  aspectRatio: 'landscape' | 'portrait';
  style: string;
  voice: string;
  mood: string;
  storyDna: ResolvedStoryDna;
  facelessCharacter?: boolean;
  noMusic?: boolean;
  characterVisualLock: string;
  propContinuityLock?: string;
  worldVisualLock: string;
  cameraFraming: string;
  actionDescription: string;
  continuityBridge?: string;
  dialogue?: string;
  sfxAndMusic?: string;
  musicCue?: string;
  sceneNumber?: number;
}

function buildCinematicVeoPrompt(params: BuildCinematicVeoPromptParams): string {
  const MAX_PROMPT_CHARS = 1600;
  const styleKey = resolveStyleKey(params.style);
  const styleFaceDirective = getStyleFaceDirective(styleKey, Boolean(params.facelessCharacter));
  const styleMotionHint = getStyleMotionHint(styleKey);
  const aspectText =
    params.aspectRatio === 'landscape'
      ? '16:9 widescreen framing'
      : '9:16 vertical portrait framing';
  const rawStyleProfile = resolveStyleRenderProfile(params.style);
  const styleWithoutFace = params.facelessCharacter
    ? isBlockyGameOrToyStyle(styleKey)
      ? `${stripFacialFeatureTerms(rawStyleProfile)}, ${styleFaceDirective}`
      : `clean stylized flat-matte minimalist animation, non-photorealistic silhouette, rear or side-angle framing, ${stripFacialFeatureTerms(
          stripHumanSkinShadingTerms(rawStyleProfile)
        )}`
    : rawStyleProfile;
  const effectiveNoMusic =
    Boolean(params.noMusic) || params.storyDna.music_direction === 'none_ambient';
  const styleProfile = effectiveNoMusic
    ? stripMusicTerms(styleWithoutFace)
    : styleWithoutFace;
  const voiceProfile = resolveVoiceAcousticProfile(params.voice);
  const voiceSignature = effectiveNoMusic
    ? stripMusicTerms(voiceProfile.signature)
    : voiceProfile.signature;
  const camera = cleanProseFragment(params.cameraFraming) || 'Smooth eye-level off-center shot';
  const rawCharDna = cleanProseFragment(params.characterVisualLock);
  const baseCharDna = isBlockyGameOrToyStyle(styleKey)
    ? sanitizeBrandTrademarks(stripHumanSkinShadingTerms(rawCharDna))
    : rawCharDna;
  const charDna = params.facelessCharacter
    ? baseCharDna.includes(styleFaceDirective)
      ? baseCharDna
      : `${stripFacialFeatureTerms(baseCharDna)}, ${styleFaceDirective}`
    : baseCharDna;
  const rawWorldDna = cleanProseFragment(params.worldVisualLock);
  const worldDna = isBlockyGameOrToyStyle(styleKey)
    ? sanitizeBrandTrademarks(stripHumanSkinShadingTerms(rawWorldDna))
    : rawWorldDna;
  const bridge = params.continuityBridge ? cleanProseFragment(params.continuityBridge) : '';
  const rawAction = cleanProseFragment(params.actionDescription);
  const dedupedRawAction = rawCharDna
    ? rawAction.split(rawCharDna).join('The subject').replace(/\s+/g, ' ').trim()
    : rawAction;
  const actionNoFace = params.facelessCharacter
    ? stripFacialFeatureTerms(dedupedRawAction)
    : dedupedRawAction;
  const actionCleanBrand = isBlockyGameOrToyStyle(styleKey)
    ? sanitizeBrandTrademarks(stripHumanSkinShadingTerms(actionNoFace))
    : actionNoFace;
  const action = effectiveNoMusic ? stripMusicTerms(actionCleanBrand) : actionCleanBrand;

  const isSilentMode =
    params.storyDna.audio_mode === 'silent_foley' ||
    params.storyDna.story_arc === 'silent_visual' ||
    voiceProfile.speechMode === 'instrumental';
  const cleanedDialogue = isSilentMode
    ? ''
    : trimDialogueForDuration(params.dialogue || '', params.duration);

  const genreNotes = GENRE_STYLE_NOTES[params.storyDna.genre_mood];
  const rawSfx = cleanProseFragment(params.sfxAndMusic);
  const buzzCleanSfx = stripBuzzAndDroneSfx(rawSfx, action);
  const sanitizedSfx = effectiveNoMusic ? stripMusicTerms(buzzCleanSfx) : buzzCleanSfx;
  const cleanedSfx =
    sanitizedSfx && sanitizedSfx.length >= 6 ? sanitizedSfx : genreNotes.sfx;
  const musicCue =
    params.musicCue && params.musicCue !== 'none' && !effectiveNoMusic
      ? ` Music cue: ${params.musicCue}.`
      : '';

  const opener = `A ${aspectText} ${camera.charAt(0).toLowerCase() + camera.slice(1)} captures ${charDna} in ${worldDna}.`;
  const propClause = params.propContinuityLock
    ? `Prop continuity: ${cleanProseFragment(params.propContinuityLock)}.`
    : '';
  const styleSentence = `Style: ${styleProfile}.`;

  let audioSentence = effectiveNoMusic
    ? `Natural SFX: ${cleanedSfx}. ${NO_MUSIC_DIRECTIVE}`
    : `SFX: ${cleanedSfx}.${musicCue}`;

  let continuousActingCue = '';

  if (isSilentMode) {
    audioSentence = effectiveNoMusic
      ? `No dialogue, no narration, no talking (characters keep mouths closed and natural). Pure diegetic foley: ${cleanedSfx}. ${NO_MUSIC_DIRECTIVE}`
      : `No dialogue, no narration, no talking (characters keep mouths closed and natural). Pure diegetic foley: ${cleanedSfx}.${musicCue}`;
    continuousActingCue =
      'Continuous purposeful acting across all 8s, no dead stare.';
  } else if (cleanedDialogue) {
    if (params.facelessCharacter) {
      const charVoiceSig =
        params.storyDna.audio_mode === 'dialog_karakter' && voiceProfile.speechMode === 'off_screen_narration'
          ? VOICE_ACOUSTIC_PROFILES.adult_neutral.signature
          : voiceSignature;
      audioSentence = `Close-mic voiceover (zero mouth movement) in ${charVoiceSig}: "${cleanedDialogue}". Natural SFX: ${cleanedSfx}.${
        effectiveNoMusic ? ` ${NO_MUSIC_DIRECTIVE}` : musicCue
      }`;
      continuousActingCue =
        'Character performs continuous purposeful physical acting across the full 8 seconds with no dead-stare pauses.';
    } else if (params.storyDna.audio_mode === 'dialog_karakter') {
      const charVoiceSig =
        voiceProfile.speechMode === 'off_screen_narration'
          ? VOICE_ACOUSTIC_PROFILES.adult_neutral.signature
          : voiceSignature;
      audioSentence = `On-screen character dialogue with natural lip-sync in ${charVoiceSig}: "${cleanedDialogue}". Natural SFX: ${cleanedSfx}.${
        effectiveNoMusic ? ` ${NO_MUSIC_DIRECTIVE}` : musicCue
      }`;
    } else if (
      params.storyDna.audio_mode === 'narator_datar' ||
      params.storyDna.audio_mode === 'narator_dramatis' ||
      voiceProfile.speechMode === 'off_screen_narration'
    ) {
      const pacingHint =
        params.sceneNumber && params.sceneNumber % 2 === 0
          ? 'entering after a brief visual beat'
          : 'timed naturally with the action';
      const narrationTone =
        params.storyDna.audio_mode === 'narator_datar'
          ? `dry deadpan Indonesian narrator voice (${pacingHint})`
          : params.storyDna.audio_mode === 'narator_dramatis'
          ? `dramatic cinematic Indonesian narrator voice (${pacingHint})`
          : `${voiceSignature} (${pacingHint})`;
      audioSentence = `Off-screen narration (character keeps mouth closed and natural, not speaking aloud) in ${narrationTone}: "${cleanedDialogue}". Natural SFX: ${cleanedSfx}.${
        effectiveNoMusic ? ` ${NO_MUSIC_DIRECTIVE}` : musicCue
      }`;
      continuousActingCue =
        'Character performs continuous purposeful physical acting across the full 8 seconds with no dead-stare pauses.';
    } else {
      audioSentence = `On-screen character dialogue with natural lip-sync in ${voiceSignature}: "${cleanedDialogue}". Natural SFX: ${cleanedSfx}.${
        effectiveNoMusic ? ` ${NO_MUSIC_DIRECTIVE}` : musicCue
      }`;
    }
  }

  const qualityAnchor = params.facelessCharacter
    ? `Smooth 24fps, consistent proportions, ${styleFaceDirective}.`
    : `Smooth 24fps, consistent proportions, ${styleFaceDirective}.`;

  const baseMotion = [bridge, action].filter(Boolean).join(' ');
  const punctuatedMotion = baseMotion
    ? baseMotion.endsWith('.') || baseMotion.endsWith('!') || baseMotion.endsWith('?')
      ? baseMotion
      : `${baseMotion}.`
    : '';
  const motionSentence = [punctuatedMotion, styleMotionHint, continuousActingCue]
    .filter(Boolean)
    .join(' ');
  const normalizedMotion = motionSentence.endsWith('.') ? motionSentence : `${motionSentence}.`;

  const fullPrompt = [opener, propClause, normalizedMotion, styleSentence, audioSentence, qualityAnchor]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (fullPrompt.length <= MAX_PROMPT_CHARS) {
    return fullPrompt;
  }

  // Trim descriptive middle text (motion + style) first so opener, audioSentence (AUDIO RULE), and qualityAnchor are never cut off
  const protectedHead = [opener, propClause].filter(Boolean).join(' ');
  const protectedTail = `${audioSentence} ${qualityAnchor}`;
  const budgetForMiddle = MAX_PROMPT_CHARS - protectedHead.length - protectedTail.length - 4;
  if (budgetForMiddle >= 60) {
    const trimmedMotion = enforceMaxPromptLength(normalizedMotion, Math.floor(budgetForMiddle * 0.6));
    const trimmedStyle = enforceMaxPromptLength(styleSentence, Math.floor(budgetForMiddle * 0.4));
    const assembled = [protectedHead, trimmedMotion, trimmedStyle, protectedTail]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (assembled.length <= MAX_PROMPT_CHARS) {
      return assembled;
    }
  }

  const minimalMotion = enforceMaxPromptLength(normalizedMotion, Math.max(40, MAX_PROMPT_CHARS - protectedHead.length - protectedTail.length - 4));
  return [protectedHead, minimalMotion, protectedTail]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_PROMPT_CHARS);
}

app.post('/api/studio/prompts/enhance', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;

  const body = req.body && typeof req.body === 'object' ? { ...req.body } : {};
  const mode: 'single' | 'episode' = body.mode === 'episode' ? 'episode' : 'single';
  const facelessCharacter = Boolean(body.facelessCharacter);
  const noMusic = Boolean(body.noMusic);
  const storyDna = resolveServerStoryDna(body.story_dna, noMusic);
  const effectiveNoMusic = noMusic || storyDna.music_direction === 'none_ambient';
  const duration = 8 as const;
  const aspectRatio: 'landscape' | 'portrait' =
    body.aspectRatio === 'portrait' ? 'portrait' : 'landscape';
  const style = String(body.style || '3D Pixar Cartoon');
  const voice = String(body.voice || 'Narator Dongeng Ramah');
  const mood = String(body.mood || storyDna.genre_mood);
  const fallbackModel = `veo-3.1-lite-8s-${aspectRatio}`;

  const rawIdea = String(body.idea || '').trim();
  const noMusicRule = effectiveNoMusic ? ' No BGM/music, Foley only.' : '';
  const dnaGuide = `Tone:${storyDna.audience_tone}, Genre:${storyDna.genre_mood}, Arc:${storyDna.story_arc}, Audio:${storyDna.audio_mode}. Concrete object/problem from idea, no greetings/cliches.${noMusicRule}`;
  const singleShotGuide =
    mode === 'single' && rawIdea
      ? enforceMaxPromptLength(`${rawIdea} — ${dnaGuide}`, 950)
      : enforceMaxPromptLength(rawIdea, 950);

  const student = req.qizaSession!.student;
  const enhanceCost = Math.max(0, Math.floor(CREDIT_COSTS.ENHANCE_STORYBOARD));
  const idempotencyKey =
    (typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()) ||
    crypto.randomUUID();

  const isUnlimited = hasUnlimitedCredits(student);
  let deduction: Awaited<ReturnType<typeof deductCreditsAtomic>>;
  try {
    deduction = await deductCreditsAtomic({
      userId: student.user_id,
      initialCredits: student.credits,
      cost: enhanceCost,
      idempotencyKey,
      isUnlimited
    });
  } catch (err: any) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/prompts/enhance',
      userId: student.user_id,
      status: 500,
      error: err
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }

  if (!deduction.ok) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/prompts/enhance',
      userId: student.user_id,
      status: 402,
      rawBody: `Insufficient credits for enhance: balance=${deduction.balanceAfter}, cost=${enhanceCost}`
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }

  try {
    const attemptResult = await fetchWithBoundedRetry({
      url: `${KEEPS_API_URL}/api/v1/prompts/enhance`,
      init: {
        method: 'POST',
        headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...body,
          duration,
          mode,
          idea: singleShotGuide
        })
      },
      maxRetries: 2,
      backoffMs: 1200,
      validateParsed: (p) => Boolean(p && Object.keys(p).length > 0)
    });

    if (attemptResult.error || !attemptResult.response || !attemptResult.response.ok) {
      const refund = await refundLedgerOnce({
        userId: student.user_id,
        ledgerId: deduction.ledgerId
      }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
      const errStatus = attemptResult.response ? attemptResult.response.status : 502;
      const rawErrBody =
        attemptResult.error ||
        (Object.keys(attemptResult.parsed).length > 0 ? attemptResult.parsed : attemptResult.text);
      const sanitized = sanitizeStudioError({
        route: 'POST /api/studio/prompts/enhance',
        userId: student.user_id,
        userName: student.name,
        style,
        status: errStatus,
        rawBody: typeof rawErrBody === 'string' || (rawErrBody && !(rawErrBody instanceof Error)) ? rawErrBody : undefined,
        error: rawErrBody instanceof Error ? rawErrBody : undefined,
        refunded: refund.refunded,
        deductionStatus: refund.refunded ? 'refunded' : 'no_charge_or_already_refunded',
        autoRetryAttempted: attemptResult.retriesAttempted > 0,
        autoRetryCount: attemptResult.retriesAttempted,
        retryOutcome: attemptResult.retriesAttempted > 0 ? 'failed_after_retry' : undefined
      });
      return res.status(sanitized.httpStatus).json(sanitized.body);
    }

    const parsed = attemptResult.parsed;
    await attachJobIdToLedger(deduction.ledgerId, `enhance:${deduction.ledgerId}`).catch(() => {});
    if (attemptResult.retriesAttempted > 0) {
      recordAutoResolvedEvent({
        route: 'POST /api/studio/prompts/enhance',
        userId: student.user_id,
        userName: student.name,
        category: 'TRANSIENT_NETWORK',
        autoRetryCount: attemptResult.retriesAttempted,
        detail: `Enhance berhasil setelah ${attemptResult.retriesAttempted}x auto-retry tanpa beban kredit ganda.`
      });
    }

    const sb = (parsed.storyboard && typeof parsed.storyboard === 'object'
      ? parsed.storyboard
      : parsed) as Record<string, any>;

    const rawRecModel =
      typeof parsed.recommendedModel === 'string' && parsed.recommendedModel.trim()
        ? parsed.recommendedModel
            .trim()
            .replace(/veo-3\.1-fast/g, 'veo-3.1-lite')
            .replace(/-[46]s-/g, '-8s-')
        : fallbackModel;

    const charLock = buildCharacterVisualDna(
      sb.character_bible ?? body.previousCharacterBible,
      rawIdea,
      facelessCharacter,
      style
    );
    const worldLock = buildWorldVisualDna(sb.world_setting, rawIdea, storyDna.genre_mood);
    const cameraFraming =
      cleanProseFragment(sb.camera_shot || sb.camera) ||
      'wide establishing shot, static camera';
    const rawActionDesc =
      cleanProseFragment(sb.action_beat || sb.action) ||
      `The subject performs a concrete physical action anchored in "${cleanProseFragment(rawIdea)}" without greetings.`;
    const sanitizedAction = sanitizeBlacklistedPhrases(
      rawActionDesc,
      storyDna.story_arc === 'pov_monolog'
    );
    const actionDesc = effectiveNoMusic ? stripMusicTerms(sanitizedAction) : sanitizedAction;
    const sbAudio = sb.audio && typeof sb.audio === 'object' ? (sb.audio as Record<string, any>) : {};
    const isSilent =
      storyDna.audio_mode === 'silent_foley' || storyDna.story_arc === 'silent_visual';
    const dialogueText = isSilent
      ? ''
      : sanitizeBlacklistedPhrases(
          trimDialogueForDuration(
            cleanProseFragment(sb.dialogue_or_vo ?? sbAudio.dialogue),
            duration
          ),
          storyDna.story_arc === 'pov_monolog'
        );
    const genreNotes = GENRE_STYLE_NOTES[storyDna.genre_mood];
    const rawSfxText = cleanProseFragment(sb.sfx_ambience || sbAudio.sfx_and_music);
    const buzzFreeSingleSfx = stripBuzzAndDroneSfx(rawSfxText, rawIdea);
    const sfxText = effectiveNoMusic
      ? stripMusicTerms(buzzFreeSingleSfx) || genreNotes.sfx
      : buzzFreeSingleSfx || genreNotes.sfx;
    const musicCue = resolveMusicCue(storyDna.music_direction, effectiveNoMusic, 0, 1);

    const compiledVeoPrompt = buildCinematicVeoPrompt({
      mode,
      duration,
      aspectRatio,
      style,
      voice,
      mood,
      storyDna,
      facelessCharacter,
      noMusic: effectiveNoMusic,
      characterVisualLock: charLock,
      worldVisualLock: worldLock,
      cameraFraming,
      actionDescription: actionDesc,
      dialogue: dialogueText,
      sfxAndMusic: sfxText,
      musicCue
    });

    const baseVisualStyle = facelessCharacter
      ? stripFacialFeatureTerms(resolveStyleRenderProfile(style))
      : resolveStyleRenderProfile(style);

    return res.json({
      ...parsed,
      story_dna: storyDna,
      storyboard: {
        ...sb,
        production_mode: mode,
        faceless_character: facelessCharacter,
        no_music: effectiveNoMusic,
        story_dna: storyDna,
        scene_number: 1,
        pacing: cleanProseFragment(sb.pacing) || genreNotes.pacing,
        camera_shot: cameraFraming,
        action_beat: actionDesc,
        emotion_shift: cleanProseFragment(sb.emotion_shift) || 'focused -> surprised',
        dialogue_or_vo: dialogueText,
        sfx_ambience: sfxText,
        music_cue: musicCue,
        video_prompt: compiledVeoPrompt,
        visual_style: effectiveNoMusic ? stripMusicTerms(baseVisualStyle) : baseVisualStyle,
        camera: cameraFraming,
        action: actionDesc,
        world_setting: worldLock,
        audio: {
          voice_type: voice,
          dialogue: dialogueText || '-',
          sfx_and_music: sfxText
        },
        compiled_veo_prompt: compiledVeoPrompt
      },
      recommendedModel: rawRecModel,
      balanceAfter: deduction.balanceAfter,
      meta: {
        ...(parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {}),
        production_mode: mode
      }
    });
  } catch (err: any) {
    const refund = await refundLedgerOnce({
      userId: student.user_id,
      ledgerId: deduction.ledgerId
    }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/prompts/enhance',
      userId: student.user_id,
      status: 502,
      error: err,
      refunded: refund.refunded
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }
});

app.post('/api/studio/episodes/storyboard', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;

  const rawIdea = String(req.body?.idea || '').trim();
  if (rawIdea.length < 5) {
    return res.status(400).json({ error: 'Ide cerita episode minimal 5 karakter.' });
  }

  const rawCount = Number(req.body?.sceneCount);
  const sceneCount: 2 | 3 | 4 = rawCount === 2 ? 2 : rawCount === 4 ? 4 : 3;
  const duration = 8 as const;
  const aspectRatio: 'landscape' | 'portrait' =
    req.body?.aspectRatio === 'portrait' ? 'portrait' : 'landscape';
  const style = String(req.body?.style || '3D Pixar Cartoon');
  const voice = String(req.body?.voice || 'Narator Dongeng Ramah');
  const facelessCharacter = Boolean(req.body?.facelessCharacter);
  const noMusic = Boolean(req.body?.noMusic);
  const storyDna = resolveServerStoryDna(req.body?.story_dna, noMusic);
  const effectiveNoMusic = noMusic || storyDna.music_direction === 'none_ambient';
  const mood = String(req.body?.mood || storyDna.genre_mood);
  const recommendedModel = `veo-3.1-lite-8s-${aspectRatio}`;
  const episodeSeed = Math.floor(100000 + Math.random() * 900000);
  const student = req.qizaSession!.student;
  const episodeEnhanceCost = Math.max(0, Math.floor(CREDIT_COSTS.ENHANCE_STORYBOARD * sceneCount));
  const idempotencyKey =
    (typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()) ||
    crypto.randomUUID();

  const isUnlimited = hasUnlimitedCredits(student);
  let deduction: Awaited<ReturnType<typeof deductCreditsAtomic>>;
  try {
    deduction = await deductCreditsAtomic({
      userId: student.user_id,
      initialCredits: student.credits,
      cost: episodeEnhanceCost,
      idempotencyKey,
      isUnlimited
    });
  } catch (err: any) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/episodes/storyboard',
      userId: student.user_id,
      status: 500,
      error: err
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }

  if (!deduction.ok) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/episodes/storyboard',
      userId: student.user_id,
      status: 402,
      rawBody: `Insufficient credits for episode storyboard: balance=${deduction.balanceAfter}, cost=${episodeEnhanceCost}`
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }
  const isSilentEpisode =
    storyDna.audio_mode === 'silent_foley' || storyDna.story_arc === 'silent_visual';

  const CAMERA_PROGRESSION_HINTS: Record<number, string[]> = {
    2: [
      'wide off-center rule-of-thirds establishing shot with foreground framing elements, slow push-in',
      'low-angle reverse-angle close shot for the concrete payoff reveal'
    ],
    3: [
      'wide off-center rule-of-thirds establishing shot with foreground framing elements, slow push-in',
      'tight angled over-the-shoulder shot past foreground props focusing on character reaction and hands',
      'low-angle prop-to-face reveal shot tilting up for the final payoff'
    ],
    4: [
      'wide off-center rule-of-thirds establishing shot with foreground framing elements, slow push-in',
      'tight angled over-the-shoulder shot past foreground props focusing on character reaction and hands',
      'low-angle diagonal side-tracking medium shot moving across the room',
      'tight macro prop-to-face reveal shot tilting up for the concrete story payoff'
    ]
  };

  const PACING_BY_INDEX = [
    GENRE_STYLE_NOTES[storyDna.genre_mood].pacing,
    'snappy_cut',
    'beat_drop',
    'measured_hold'
  ];

  const ACT_LABELS_BY_COUNT: Record<2 | 3 | 4, string[]> = {
    2: ['Pembuka', 'Penutup'],
    3: ['Pembuka', 'Eskalasi', 'Resolusi'],
    4: ['Pembuka', 'Reaksi & Masalah', 'Titik Balik', 'Penutup']
  };

  const cameraHints = CAMERA_PROGRESSION_HINTS[sceneCount];
  const actLabels = ACT_LABELS_BY_COUNT[sceneCount];

  let runningBible: unknown = req.body?.previousCharacterBible ?? null;
  let episodeTitle = '';
  let characterVisualDna = '';
  let propContinuity = '';
  let worldVisualDna = '';

  const rawVisualStyle = resolveStyleRenderProfile(style);
  const visualStyleNoFace = facelessCharacter
    ? stripFacialFeatureTerms(rawVisualStyle)
    : rawVisualStyle;
  const visualStyle = effectiveNoMusic ? stripMusicTerms(visualStyleNoFace) : visualStyleNoFace;
  const voiceProfile = resolveVoiceAcousticProfile(voice);
  const genreNotes = GENRE_STYLE_NOTES[storyDna.genre_mood];

  const generatedScenes: any[] = [];
  const priorActions: string[] = [];
  const usedCameras = new Set<string>();
  const usedPacings = new Set<string>();
  let lockedPovMode: '1st' | '3rd' | null = null;
  let lastExclamationOpener = '';
  let totalSceneRetries = 0;

  for (let i = 0; i < sceneCount; i++) {
    const sceneNumber = i + 1;
    const actLabel = actLabels[i] || `Adegan ${sceneNumber}`;
    const suggestedCamera = cameraHints[i] || cameraHints[cameraHints.length - 1];
    const suggestedPacing = PACING_BY_INDEX[i % PACING_BY_INDEX.length];

    const faceRule = facelessCharacter
      ? 'Stylized minimalist silhouette design (wooden-peg or flat-2D featureless head, rear/three-quarter/side framing, zero eye-socket shadows).'
      : 'Normal warm expressive eyes with pupils/catchlights, eyebrows, and lively posture on ALL characters (no blank/mannequin heads).';

    const audioRule = isSilentEpisode
      ? 'Audio: silent_foley (empty dialogue, diegetic Foley only).'
      : storyDna.audio_mode === 'dialog_karakter'
      ? 'Audio: dialog_karakter (fresh character lip-sync line in Indonesian, no repeated exclamation opener).'
      : `Audio: ${storyDna.audio_mode} (fresh narrator line in Indonesian, consistent 1st OR 3rd person POV across ALL scenes, no vague fortune-cookie ending).`;

    const noMusicRule = effectiveNoMusic
      ? 'No BGM/music/melody/whistle/hum/buzz; crisp Foley only.'
      : 'No electrical buzz/hum SFX unless requested.';
    const lastActionSnippet =
      priorActions.length > 0
        ? `Prev: ${priorActions[priorActions.length - 1].slice(0, 110)}. Advance to NEW blocking/turn in same locked room (${worldVisualDna.slice(0, 90)}), never repeat prior verb or spawn random spiderwebs/portals.`
        : 'Start mid-situation on concrete object/problem, no greetings.';
    const payoffRule =
      sceneNumber === sceneCount
        ? 'FINAL SCENE: Deliver a concrete visual/story payoff tied to the user idea (no vague philosophical quote).'
        : '';

    const progressionDirective = [
      `Scene ${sceneNumber}/${sceneCount} (${actLabel}).`,
      `DNA: ${storyDna.genre_mood}/${storyDna.story_arc}/${storyDna.audience_tone}.`,
      `Cam: ${suggestedCamera}.`,
      lastActionSnippet,
      payoffRule,
      faceRule,
      audioRule,
      noMusicRule,
      'No cliche greetings/waving/jumping at camera.'
    ]
      .filter(Boolean)
      .join(' ');

    // keeps-api requires idea <= 1000 chars
    const scenePromptIdea = enforceMaxPromptLength(
      `${rawIdea} | ${progressionDirective}`,
      950
    );

    const sceneAttempt = await fetchWithBoundedRetry({
      url: `${KEEPS_API_URL}/api/v1/prompts/enhance`,
      init: {
        method: 'POST',
        headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          idea: scenePromptIdea,
          style,
          voice,
          mood,
          duration,
          aspectRatio,
          previousCharacterBible: runningBible
        })
      },
      maxRetries: 2,
      backoffMs: 1200,
      validateParsed: (p) => {
        const candidate = p?.storyboard && typeof p.storyboard === 'object' ? p.storyboard : p;
        return candidate?.safety_passed === false || Boolean(cleanProseFragment(candidate?.action_beat || candidate?.action));
      }
    });
    totalSceneRetries += sceneAttempt.retriesAttempted;

    if (sceneAttempt.error || !sceneAttempt.response || !sceneAttempt.response.ok) {
      const refund = await refundLedgerOnce({
        userId: student.user_id,
        ledgerId: deduction.ledgerId
      }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
      const errStatus = sceneAttempt.response ? sceneAttempt.response.status : 502;
      const sanitized = sanitizeStudioError({
        route: 'POST /api/studio/episodes/storyboard',
        userId: student.user_id,
        userName: student.name,
        style,
        status: errStatus,
        rawBody:
          sceneAttempt.error
            ? undefined
            : Object.keys(sceneAttempt.parsed).length > 0
            ? sceneAttempt.parsed
            : sceneAttempt.text,
        error: sceneAttempt.error || undefined,
        refunded: refund.refunded,
        deductionStatus: refund.refunded ? 'refunded' : 'no_charge_or_already_refunded',
        autoRetryAttempted: totalSceneRetries > 0,
        autoRetryCount: totalSceneRetries,
        retryOutcome: totalSceneRetries > 0 ? 'failed_after_retry' : undefined
      });
      return res.status(sanitized.httpStatus).json(sanitized.body);
    }

    const parsed = sceneAttempt.parsed;
    const sb = (parsed.storyboard && typeof parsed.storyboard === 'object'
      ? parsed.storyboard
      : parsed) as Record<string, any>;

    if (sb.safety_passed === false) {
      await refundLedgerOnce({
        userId: student.user_id,
        ledgerId: deduction.ledgerId
      }).catch(() => {});
      return res.json({
        title: String(sb.title || episodeTitle || 'Cerita Episode'),
        safety_passed: false,
        safety_reason:
          sb.safety_reason ||
          'Cerita ini mengandung bagian yang belum cocok untuk ditayangkan.',
        character_bible: runningBible,
        world_setting: '',
        recommendedModel,
        production_mode: 'episode',
        scenes: []
      });
    }

    const rawSceneAction = cleanProseFragment(sb.action_beat || sb.action);
    if (!rawSceneAction) {
      const refund = await refundLedgerOnce({
        userId: student.user_id,
        ledgerId: deduction.ledgerId
      }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
      const sanitized = sanitizeStudioError({
        route: 'POST /api/studio/episodes/storyboard',
        userId: student.user_id,
        userName: student.name,
        style,
        status: 502,
        rawBody: `Empty action from LLM on scene ${sceneNumber}`,
        refunded: refund.refunded,
        deductionStatus: refund.refunded ? 'refunded' : 'no_charge_or_already_refunded',
        autoRetryAttempted: totalSceneRetries > 0,
        autoRetryCount: totalSceneRetries,
        retryOutcome: totalSceneRetries > 0 ? 'empty_after_retry' : undefined
      });
      return res.status(sanitized.httpStatus).json(sanitized.body);
    }

    if (sb.character_bible !== undefined && sb.character_bible !== null) {
      runningBible = sb.character_bible;
    }

    if (i === 0) {
      episodeTitle =
        typeof sb.title === 'string' && sb.title.trim()
          ? sb.title.trim()
          : 'Episode Animasi';
      characterVisualDna = buildCharacterVisualDna(runningBible, rawIdea, facelessCharacter, style);
      worldVisualDna = buildWorldVisualDna(sb.world_setting, rawIdea, storyDna.genre_mood);
      propContinuity =
        enforceMaxPromptLength(
          cleanProseFragment(sb.prop_continuity) ||
            'Consistent key props, outfit details, and facial features across every cut',
          140
        );
    }

    // Deduplicate camera_shot & pacing across consecutive scenes
    let cameraShot = cleanProseFragment(sb.camera_shot || sb.camera) || suggestedCamera;
    if (i > 0 && cameraShot.toLowerCase() === generatedScenes[i - 1].camera_shot.toLowerCase()) {
      cameraShot =
        cameraHints.find((c) => !usedCameras.has(c.toLowerCase())) ||
        `${suggestedCamera} (distinct angle ${sceneNumber})`;
    }
    usedCameras.add(cameraShot.toLowerCase());

    let pacing = cleanProseFragment(sb.pacing) || suggestedPacing;
    const pacingFallbacks = ['snappy_cut', 'deadpan_pause', 'beat_drop', 'measured_hold', 'quiet_observation', 'comedic_snap'];
    if (i > 0 && pacing.toLowerCase() === generatedScenes[i - 1].pacing.toLowerCase()) {
      pacing =
        pacingFallbacks.find((p) => p.toLowerCase() !== generatedScenes[i - 1].pacing.toLowerCase()) ||
        'beat_drop';
    }
    usedPacings.add(pacing.toLowerCase());

    const sanitizedAction = sanitizeBlacklistedPhrases(
      rawSceneAction,
      storyDna.story_arc === 'pov_monolog'
    );
    const fullAction = effectiveNoMusic ? stripMusicTerms(sanitizedAction) : sanitizedAction;
    priorActions.push(fullAction);

    const sbAudio = sb.audio && typeof sb.audio === 'object' ? (sb.audio as Record<string, any>) : {};
    let dialogueOrVo = isSilentEpisode
      ? ''
      : sanitizeBlacklistedPhrases(
          trimDialogueForDuration(
            cleanProseFragment(sb.dialogue_or_vo ?? sbAudio.dialogue),
            duration
          ),
          storyDna.story_arc === 'pov_monolog'
        );

    if (dialogueOrVo) {
      // Lock 1st-person vs 3rd-person POV across all scenes
      const hasFirstPerson = /\b(aku|saya)\b|[a-z]{3,}ku\b/i.test(dialogueOrVo);
      const hasThirdPerson = /\b(dia|ia)\b|[a-z]{3,}nya\b/i.test(dialogueOrVo);
      if (!lockedPovMode) {
        if (hasFirstPerson && !hasThirdPerson) lockedPovMode = '1st';
        else if (hasThirdPerson) lockedPovMode = '3rd';
      } else if (lockedPovMode === '1st' && hasThirdPerson && !hasFirstPerson) {
        dialogueOrVo = dialogueOrVo
          .replace(/\b([a-z]{3,})nya\b/gi, '$1ku')
          .replace(/\b(dia|ia)\b/gi, 'aku');
      } else if (lockedPovMode === '3rd' && hasFirstPerson && !hasThirdPerson) {
        dialogueOrVo = dialogueOrVo
          .replace(/\b([a-z]{3,})ku\b/gi, '$1nya')
          .replace(/\b(aku|saya)\b/gi, 'dia');
      }

      // Avoid repeating the same exclamation opener across consecutive scenes
      const openerMatch = dialogueOrVo.match(/^(aduh|ups|wah|lho|loh|eh|astaga)[,!.\s]+/i);
      if (openerMatch) {
        const currentOpener = openerMatch[1].toLowerCase();
        if (currentOpener === lastExclamationOpener) {
          dialogueOrVo = dialogueOrVo.slice(openerMatch[0].length).trim();
          if (dialogueOrVo) {
            dialogueOrVo = dialogueOrVo.charAt(0).toUpperCase() + dialogueOrVo.slice(1);
          }
        } else {
          lastExclamationOpener = currentOpener;
        }
      } else {
        lastExclamationOpener = '';
      }
    }

    const rawSfx = cleanProseFragment(sb.sfx_ambience || sbAudio.sfx_and_music);
    const buzzFreeSfx = stripBuzzAndDroneSfx(rawSfx, rawIdea);
    const sfxAmbience = effectiveNoMusic
      ? stripMusicTerms(buzzFreeSfx) || genreNotes.sfx
      : buzzFreeSfx || genreNotes.sfx;

    const sceneMusicCue = resolveMusicCue(
      storyDna.music_direction,
      effectiveNoMusic,
      i,
      sceneCount
    );

    const emotionShift =
      cleanProseFragment(sb.emotion_shift) ||
      (i === 0 ? 'focused -> curious' : i === sceneCount - 1 ? 'tense -> relieved' : 'curious -> surprised');

    const compiledVeoPrompt = buildCinematicVeoPrompt({
      mode: 'episode',
      duration,
      aspectRatio,
      style,
      voice,
      mood,
      storyDna,
      facelessCharacter,
      noMusic: effectiveNoMusic,
      characterVisualLock: characterVisualDna,
      propContinuityLock: propContinuity,
      worldVisualLock: worldVisualDna,
      cameraFraming: cameraShot,
      actionDescription: fullAction,
      dialogue: dialogueOrVo,
      sfxAndMusic: sfxAmbience,
      musicCue: sceneMusicCue,
      sceneNumber
    });

    // Only mark continuous framing if camera_shot is identical (which we avoid) AND action explicitly continues same frame
    const isContinuousFraming = false;

    generatedScenes.push({
      sceneNumber,
      scene_number: sceneNumber,
      actLabel,
      shotType: cameraShot,
      isContinuousFraming,
      pacing,
      camera_shot: cameraShot,
      action_beat: fullAction,
      emotion_shift: emotionShift,
      dialogue_or_vo: dialogueOrVo,
      sfx_ambience: sfxAmbience,
      music_cue: sceneMusicCue,
      video_prompt: compiledVeoPrompt,
      recommendedModel,
      storyboard: {
        safety_passed: true,
        production_mode: 'episode',
        faceless_character: facelessCharacter,
        no_music: effectiveNoMusic,
        story_dna: storyDna,
        scene_number: sceneNumber,
        pacing,
        camera_shot: cameraShot,
        action_beat: fullAction,
        emotion_shift: emotionShift,
        dialogue_or_vo: dialogueOrVo,
        sfx_ambience: sfxAmbience,
        music_cue: sceneMusicCue,
        video_prompt: compiledVeoPrompt,
        title: `${episodeTitle} — ${actLabel}`,
        visual_style: visualStyle,
        camera: cameraShot,
        action: fullAction,
        world_setting: worldVisualDna,
        audio: {
          voice_type: voice,
          dialogue: isSilentEpisode ? '-' : dialogueOrVo || '-',
          sfx_and_music: sfxAmbience
        },
        compiled_veo_prompt: compiledVeoPrompt,
        character_bible: runningBible
      }
    });
  }

  if (totalSceneRetries > 0) {
    recordAutoResolvedEvent({
      route: 'POST /api/studio/episodes/storyboard',
      userId: student.user_id,
      userName: student.name,
      category: 'TRANSIENT_NETWORK',
      autoRetryCount: totalSceneRetries,
      detail: `Storyboard (${sceneCount} adegan) berhasil setelah ${totalSceneRetries}x auto-retry tanpa beban kredit ganda.`
    });
  }
  await attachJobIdToLedger(deduction.ledgerId, `storyboard:${deduction.ledgerId}`).catch(() => {});

  return res.json({
    title: episodeTitle || 'Episode Animasi',
    safety_passed: true,
    story_dna: storyDna,
    episodeSeed,
    facelessCharacter,
    noMusic: effectiveNoMusic,
    characterVisualDna,
    propContinuity,
    worldVisualDna,
    voiceAcousticSignature: voiceProfile.signature,
    voiceSpeechMode: voiceProfile.speechMode,
    character_bible: runningBible,
    world_setting: worldVisualDna,
    recommendedModel,
    production_mode: 'episode',
    balanceAfter: deduction.balanceAfter,
    scenes: generatedScenes
  });
});

function normalizeJobStatus(rawStatus: unknown): 'queued' | 'processing' | 'completed' | 'failed' {
  const s = String(rawStatus || '').toLowerCase();
  if (s === 'completed' || s === 'succeeded' || s === 'done') return 'completed';
  if (s === 'failed' || s === 'error' || s === 'cancelled' || s === 'canceled') return 'failed';
  if (s === 'processing' || s === 'running' || s === 'in_progress') return 'processing';
  return 'queued';
}

function extractVideoUrlFromJob(jobObj: any): string | null {
  const candidate =
    jobObj?.result?.videoPath ||
    jobObj?.result?.videoUrl ||
    jobObj?.videoPath ||
    jobObj?.videoUrl ||
    '';
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
}

async function upsertPersistedJob(record: {
  job_id: string;
  creator_id: string;
  user_name?: string | null;
  project_id?: string | null;
  scene_index?: number | null;
  job_type: 'single' | 'episode_scene' | 'merge';
  status: 'submitting' | 'queued' | 'processing' | 'completed' | 'failed';
  idea?: string | null;
  title?: string | null;
  style?: string | null;
  aspect_ratio?: string | null;
  prompt?: string | null;
  video_url?: string | null;
  credit_ledger_id?: string | null;
}): Promise<PersistedJobRecord> {
  const now = new Date().toISOString();
  const full: PersistedJobRecord = {
    job_id: record.job_id,
    creator_id: record.creator_id,
    user_name: record.user_name ?? null,
    project_id: record.project_id ?? null,
    scene_index: typeof record.scene_index === 'number' ? record.scene_index : null,
    job_type: record.job_type,
    status: record.status,
    idea: record.idea ?? null,
    title: record.title ?? null,
    style: record.style ?? null,
    aspect_ratio: record.aspect_ratio ?? null,
    prompt: record.prompt ?? null,
    video_url: record.video_url ?? null,
    thumbnail_url: null,
    error_user: null,
    error_internal: null,
    ref_id: null,
    credit_ledger_id: record.credit_ledger_id ?? null,
    refunded: false,
    delivered_to_project: false,
    created_at: now,
    updated_at: now,
    completed_at: record.status === 'completed' ? now : null
  };
  memJobsMap.set(full.job_id, full);
  if (!pool) return full;

  const res = await pool.query(
    `INSERT INTO qiza_animasi_jobs (
      job_id, creator_id, user_name, project_id, scene_index, job_type, status,
      idea, title, style, aspect_ratio, prompt, video_url, credit_ledger_id, completed_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
    ON CONFLICT (job_id) DO UPDATE SET
      status = EXCLUDED.status,
      video_url = COALESCE(EXCLUDED.video_url, qiza_animasi_jobs.video_url),
      updated_at = NOW(),
      completed_at = COALESCE(EXCLUDED.completed_at, qiza_animasi_jobs.completed_at)
    RETURNING *`,
    [
      full.job_id,
      full.creator_id,
      full.user_name,
      full.project_id && isValidUuid(full.project_id) ? full.project_id : null,
      full.scene_index,
      full.job_type,
      full.status,
      full.idea,
      full.title,
      full.style,
      full.aspect_ratio,
      full.prompt,
      full.video_url,
      full.credit_ledger_id,
      full.completed_at
    ]
  );
  return (res.rows[0] as PersistedJobRecord) || full;
}

async function promotePendingJob(
  pendingJobId: string,
  realJobId: string,
  status: 'queued' | 'processing' | 'completed' | 'failed'
): Promise<boolean> {
  const mem = memJobsMap.get(pendingJobId);
  if (mem) {
    memJobsMap.delete(pendingJobId);
    mem.job_id = realJobId;
    mem.status = status;
    mem.updated_at = new Date().toISOString();
    memJobsMap.set(realJobId, mem);
  }
  if (!pool) return Boolean(mem);
  const res = await pool.query(
    `UPDATE qiza_animasi_jobs
     SET job_id = $2, status = $3, updated_at = NOW()
     WHERE job_id = $1 AND status = 'submitting'`,
    [pendingJobId, realJobId, status]
  );
  return (res.rowCount || 0) > 0;
}

async function getPersistedJobById(jobId: string): Promise<PersistedJobRecord | null> {
  if (!pool) {
    return memJobsMap.get(jobId) || null;
  }
  const res = await pool.query(`SELECT * FROM qiza_animasi_jobs WHERE job_id = $1`, [jobId]);
  return (res.rows[0] as PersistedJobRecord) || null;
}

async function listPersistedJobsForCreator(
  creatorId: string,
  limit = 20
): Promise<PersistedJobRecord[]> {
  const safeLimit = Math.min(50, Math.max(1, limit));
  if (!pool) {
    return Array.from(memJobsMap.values())
      .filter((j) => j.creator_id === creatorId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, safeLimit);
  }
  const res = await pool.query(
    `SELECT * FROM qiza_animasi_jobs
     WHERE creator_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [creatorId, safeLimit]
  );
  return res.rows as PersistedJobRecord[];
}

async function deliverCompletedJobToProject(job: PersistedJobRecord): Promise<boolean> {
  if (!job.video_url) return false;

  const videoFileName = job.video_url.split('/').pop()?.split('?')[0] || `${job.job_id}.mp4`;
  const sceneRecord = {
    sceneNumber: typeof job.scene_index === 'number' ? job.scene_index + 1 : 1,
    title: job.title || (job.idea ? job.idea.slice(0, 60) : 'Animasi Qiza'),
    idea: job.idea || '',
    style: job.style || 'Kartun 3D',
    voice: '-',
    mood: '-',
    duration: 8,
    aspectRatio: job.aspect_ratio === 'portrait' ? 'portrait' : 'landscape',
    compiledPrompt: job.prompt || '',
    videoFileName,
    videoPath: job.video_url,
    isMergedEpisode: job.job_type === 'merge',
    createdAt: new Date().toISOString()
  };

  if (!pool) {
    const existingMem = memJobsMap.get(job.job_id);
    if (!existingMem || existingMem.delivered_to_project) return false;
    existingMem.delivered_to_project = true;
    existingMem.updated_at = new Date().toISOString();
    const targetProjectId =
      existingMem.project_id && isValidUuid(existingMem.project_id)
        ? existingMem.project_id
        : crypto.randomUUID();
    const existingProj = memProjectsMap.get(targetProjectId);
    if (existingProj) {
      const scenes = Array.isArray(existingProj.scenes) ? [...existingProj.scenes] : [];
      if (!scenes.some((s: any) => s.videoPath === job.video_url)) {
        scenes.push(sceneRecord);
      }
      existingProj.scenes = scenes;
      existingProj.updated_at = new Date().toISOString();
    } else {
      memProjectsMap.set(targetProjectId, {
        id: targetProjectId,
        user_id: job.creator_id,
        title: sceneRecord.title,
        character_bible: null,
        scenes: [sceneRecord],
        credits_spent: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    }
    return true;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const claim = await client.query(
      `UPDATE qiza_animasi_jobs
       SET delivered_to_project = TRUE, updated_at = NOW()
       WHERE job_id = $1 AND delivered_to_project = FALSE
       RETURNING *`,
      [job.job_id]
    );
    if (claim.rows.length === 0) {
      await client.query('COMMIT');
      return false;
    }

    const claimed = claim.rows[0] as PersistedJobRecord;
    let projectRow: any = null;
    if (claimed.project_id && isValidUuid(claimed.project_id)) {
      const pRes = await client.query(
        `SELECT * FROM qiza_animasi_projects WHERE id = $1 AND user_id = $2`,
        [claimed.project_id, claimed.creator_id]
      );
      projectRow = pRes.rows[0] || null;
    }

    if (projectRow) {
      const existingScenes = Array.isArray(projectRow.scenes) ? [...projectRow.scenes] : [];
      const alreadyHasVideo = existingScenes.some(
        (s: any) => s && (s.videoPath === job.video_url || s.videoFileName === videoFileName)
      );
      if (!alreadyHasVideo) {
        existingScenes.push(sceneRecord);
        await client.query(
          `UPDATE qiza_animasi_projects
           SET scenes = $2::jsonb, updated_at = NOW()
           WHERE id = $1`,
          [projectRow.id, JSON.stringify(existingScenes)]
        );
      }
    } else {
      const newProjectId =
        claimed.project_id && isValidUuid(claimed.project_id)
          ? claimed.project_id
          : crypto.randomUUID();
      await client.query(
        `INSERT INTO qiza_animasi_projects (id, user_id, title, character_bible, scenes, credits_spent)
         VALUES ($1, $2, $3, NULL, $4::jsonb, 0)
         ON CONFLICT (id) DO NOTHING`,
        [newProjectId, claimed.creator_id, sceneRecord.title.slice(0, 200), JSON.stringify([sceneRecord])]
      );
      await client.query(
        `UPDATE qiza_animasi_jobs SET project_id = $2 WHERE job_id = $1 AND project_id IS NULL`,
        [claimed.job_id, newProjectId]
      );
    }

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn('[Reconciler] Gagal kirim hasil video ke project:', err);
    return false;
  } finally {
    client.release();
  }
}

async function markPersistedJobCompleted(
  jobId: string,
  videoUrl: string | null
): Promise<PersistedJobRecord | null> {
  const now = new Date().toISOString();
  const mem = memJobsMap.get(jobId);
  if (mem) {
    mem.status = 'completed';
    mem.video_url = videoUrl || mem.video_url || null;
    mem.updated_at = now;
    mem.completed_at = mem.completed_at || now;
  }
  let updated: PersistedJobRecord | null = mem || null;
  if (pool) {
    const res = await pool.query(
      `UPDATE qiza_animasi_jobs
       SET status = 'completed',
           video_url = COALESCE($2, video_url),
           updated_at = NOW(),
           completed_at = COALESCE(completed_at, NOW())
       WHERE job_id = $1
       RETURNING *`,
      [jobId, videoUrl]
    );
    if (res.rows[0]) updated = res.rows[0] as PersistedJobRecord;
  }
  if (updated && updated.video_url && !updated.delivered_to_project) {
    await deliverCompletedJobToProject(updated);
  }
  return updated;
}

async function markPersistedJobFailed(params: {
  jobId: string;
  errorUser: string;
  errorInternal: string;
  refId: string;
  refunded: boolean;
}): Promise<PersistedJobRecord | null> {
  const now = new Date().toISOString();
  const mem = memJobsMap.get(params.jobId);
  if (mem) {
    mem.status = 'failed';
    mem.error_user = params.errorUser;
    mem.error_internal = params.errorInternal;
    mem.ref_id = params.refId;
    mem.refunded = mem.refunded || params.refunded;
    mem.updated_at = now;
  }
  if (!pool) return mem || null;
  const res = await pool.query(
    `UPDATE qiza_animasi_jobs
     SET status = 'failed',
         error_user = $2,
         error_internal = $3,
         ref_id = $4,
         refunded = refunded OR $5,
         updated_at = NOW()
     WHERE job_id = $1
     RETURNING *`,
    [params.jobId, params.errorUser, params.errorInternal, params.refId, params.refunded]
  );
  return (res.rows[0] as PersistedJobRecord) || mem || null;
}

let isReconcilingJobs = false;

export async function reconcilePendingJobs(): Promise<number> {
  if (isReconcilingJobs || !KEEPS_API_KEY) return 0;
  isReconcilingJobs = true;
  let processed = 0;

  try {
    let pending: PersistedJobRecord[] = [];
    const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    if (!pool) {
      pending = Array.from(memJobsMap.values())
        .filter(
          (j) =>
            (j.status === 'queued' || j.status === 'processing') &&
            j.created_at >= cutoffIso
        )
        .sort((a, b) => a.updated_at.localeCompare(b.updated_at))
        .slice(0, 10);
    } else {
      const res = await pool.query(
        `SELECT * FROM qiza_animasi_jobs
         WHERE status IN ('queued', 'processing')
           AND created_at >= NOW() - INTERVAL '24 hours'
         ORDER BY updated_at ASC
         LIMIT 10`
      );
      pending = res.rows as PersistedJobRecord[];
    }

    for (const job of pending) {
      processed += 1;
      try {
        const upstream = await fetch(
          `${KEEPS_API_URL}/api/v1/jobs/${encodeURIComponent(job.job_id)}`,
          {
            method: 'GET',
            headers: buildKeepsHeaders(),
            signal: AbortSignal.timeout(8000)
          }
        );
        const text = await upstream.text();
        let parsed: Record<string, any> = {};
        try {
          parsed = text ? JSON.parse(text) : {};
        } catch {
          parsed = {};
        }

        if (!upstream.ok) {
          if (upstream.status === 404 || upstream.status >= 500) {
            const refund = await refundLedgerOnce({
              userId: job.creator_id,
              ledgerId: job.credit_ledger_id || undefined,
              jobId: job.job_id
            }).catch(() => ({ refunded: false, balanceAfter: 0 }));
            const sanitized = sanitizeStudioError({
              route: 'RECONCILER /api/v1/jobs/:id',
              source: 'reconciler',
              userId: job.creator_id,
              userName: job.user_name || undefined,
              jobId: job.job_id,
              style: job.style || undefined,
              status: upstream.status,
              rawBody: parsed && Object.keys(parsed).length > 0 ? parsed : text,
              refunded: refund.refunded,
              deductionStatus: refund.refunded ? 'refunded' : 'already_refunded_or_zero',
              autoRetryAttempted: Boolean(job.auto_retry_count),
              autoRetryCount: Number(job.auto_retry_count || 0)
            });
            await markPersistedJobFailed({
              jobId: job.job_id,
              errorUser: sanitized.body.error,
              errorInternal: sanitized.rawError,
              refId: sanitized.body.refId,
              refunded: sanitized.body.refunded
            });
          }
          continue;
        }

        const jobObj =
          parsed?.job && typeof parsed.job === 'object'
            ? parsed.job
            : parsed?.data?.job && typeof parsed.data.job === 'object'
            ? parsed.data.job
            : parsed;

        const nextStatus = normalizeJobStatus(jobObj?.status);
        if (nextStatus === 'completed') {
          const videoUrl = extractVideoUrlFromJob(jobObj);
          await markPersistedJobCompleted(job.job_id, videoUrl);
        } else if (nextStatus === 'failed') {
          const refund = await refundLedgerOnce({
            userId: job.creator_id,
            ledgerId: job.credit_ledger_id || undefined,
            jobId: job.job_id
          }).catch(() => ({ refunded: false, balanceAfter: 0 }));
          const sanitized = sanitizeStudioError({
            route: 'RECONCILER /api/v1/jobs/:id',
            source: 'reconciler',
            userId: job.creator_id,
            userName: job.user_name || undefined,
            jobId: job.job_id,
            style: job.style || undefined,
            status: 502,
            rawBody: jobObj?.error || parsed?.error || 'Job failed in background',
            refunded: refund.refunded,
            deductionStatus: refund.refunded ? 'refunded' : 'already_refunded_or_zero',
            autoRetryAttempted: Boolean(job.auto_retry_count),
            autoRetryCount: Number(job.auto_retry_count || 0)
          });
          await markPersistedJobFailed({
            jobId: job.job_id,
            errorUser: sanitized.body.error,
            errorInternal: sanitized.rawError,
            refId: sanitized.body.refId,
            refunded: sanitized.body.refunded
          });
        } else if (nextStatus !== job.status) {
          if (memJobsMap.has(job.job_id)) {
            memJobsMap.get(job.job_id)!.status = nextStatus;
            memJobsMap.get(job.job_id)!.updated_at = new Date().toISOString();
          }
          if (pool) {
            await pool.query(
              `UPDATE qiza_animasi_jobs SET status = $2, updated_at = NOW() WHERE job_id = $1`,
              [job.job_id, nextStatus]
            );
          }
        }
      } catch (err: any) {
        console.warn(`[Reconciler] Gagal poll job ${job.job_id}:`, err?.message || String(err));
      }
    }

    // Orphan-Debit Reaper: clean up stuck 'submitting' jobs (>3m, <24h) and dangling VIDEO debits
    const orphanCutoffIso = new Date(Date.now() - 3 * 60 * 1000).toISOString();
    const orphanCutoffMs = Date.now() - 3 * 60 * 1000;
    const minWindowMs = Date.now() - 24 * 60 * 60 * 1000;
    const minVideoRenderCost = Math.max(1, Math.floor(CREDIT_COSTS.RENDER_VIDEO_8S));

    let stuckSubmitting: PersistedJobRecord[] = [];
    if (!pool) {
      stuckSubmitting = Array.from(memJobsMap.values())
        .filter(
          (j) =>
            j.status === 'submitting' &&
            j.job_id.startsWith('pending:') &&
            j.created_at <= orphanCutoffIso &&
            j.created_at >= cutoffIso
        )
        .slice(0, 10);
    } else {
      const subRes = await pool.query(
        `UPDATE qiza_animasi_jobs
         SET status = 'failed',
             error_user = 'Proses terputus sebelum job tercatat. Kredit otomatis dikembalikan.',
             updated_at = NOW()
         WHERE job_id IN (
           SELECT job_id FROM qiza_animasi_jobs
           WHERE status = 'submitting'
             AND job_id LIKE 'pending:%'
             AND created_at <= NOW() - INTERVAL '3 minutes'
             AND created_at >= NOW() - INTERVAL '24 hours'
           ORDER BY created_at ASC
           LIMIT 10
           FOR UPDATE SKIP LOCKED
         )
         RETURNING *`
      );
      stuckSubmitting = subRes.rows as PersistedJobRecord[];
    }

    for (const job of stuckSubmitting) {
      processed += 1;
      const refund = await refundLedgerOnce({
        userId: job.creator_id,
        ledgerId: job.credit_ledger_id || undefined,
        jobId: job.job_id
      }).catch(() => ({ refunded: false, balanceAfter: 0 }));
      const sanitized = sanitizeStudioError({
        route: 'RECONCILER orphan_submitting',
        source: 'reconciler',
        userId: job.creator_id,
        userName: job.user_name || undefined,
        jobId: job.job_id,
        style: job.style || undefined,
        status: 504,
        rawBody: 'Proses terputus sebelum job tercatat di server video.',
        refunded: refund.refunded,
        deductionStatus: refund.refunded ? 'refunded' : 'already_refunded_or_zero'
      });
      await markPersistedJobFailed({
        jobId: job.job_id,
        errorUser: 'Proses terputus sebelum job tercatat. Kredit otomatis dikembalikan.',
        errorInternal: sanitized.rawError,
        refId: sanitized.body.refId,
        refunded: sanitized.body.refunded
      }).catch(() => {});
    }

    let orphanLedgers: Array<{ id: string; userId: string; jobId: string | null }> = [];
    if (!pool) {
      orphanLedgers = Array.from(memCreditLedger.values())
        .filter((r) => {
          const ts = r.createdAt ?? Date.now();
          if (ts > orphanCutoffMs || ts < minWindowMs) return false;
          if (r.cost < minVideoRenderCost || r.refunded) return false;
          if (r.status === 'unlimited_bypass' || r.status === 'refund_pending' || r.status === 'refunded') {
            return false;
          }
          if (r.idempotencyKey.startsWith('enhance:') || r.idempotencyKey.startsWith('storyboard:')) {
            return false;
          }
          if (!r.jobId || r.jobId.startsWith('pending:')) return true;
          if (r.jobId.startsWith('enhance:') || r.jobId.startsWith('storyboard:')) return false;
          return !memJobsMap.has(r.jobId);
        })
        .slice(0, 10)
        .map((r) => ({ id: r.id, userId: r.userId, jobId: r.jobId || null }));
    } else {
      const orphRes = await pool.query(
        `SELECT l.id, l.user_id, l.job_id
         FROM qiza_animasi_credit_ledger l
         WHERE l.cost >= $1
           AND l.refunded = FALSE
           AND l.status NOT IN ('unlimited_bypass', 'refund_pending', 'refunded')
           AND l.idempotency_key NOT LIKE 'enhance:%'
           AND l.idempotency_key NOT LIKE 'storyboard:%'
           AND l.created_at <= NOW() - INTERVAL '3 minutes'
           AND l.created_at >= NOW() - INTERVAL '24 hours'
           AND (
             l.job_id IS NULL
             OR l.job_id LIKE 'pending:%'
             OR (
               l.job_id NOT LIKE 'enhance:%'
               AND l.job_id NOT LIKE 'storyboard:%'
               AND NOT EXISTS (SELECT 1 FROM qiza_animasi_jobs j WHERE j.job_id = l.job_id)
             )
           )
         ORDER BY l.created_at ASC
         LIMIT 10`,
        [minVideoRenderCost]
      );
      orphanLedgers = orphRes.rows.map((r: any) => ({
        id: String(r.id),
        userId: String(r.user_id),
        jobId: r.job_id ? String(r.job_id) : null
      }));
    }

    for (const orph of orphanLedgers) {
      processed += 1;
      const refund = await refundLedgerOnce({
        userId: orph.userId,
        ledgerId: orph.id,
        jobId: orph.jobId || undefined
      }).catch(() => ({ refunded: false, balanceAfter: 0 }));
      if (refund.refunded) {
        sanitizeStudioError({
          route: 'RECONCILER orphan_ledger',
          source: 'reconciler',
          userId: orph.userId,
          jobId: orph.jobId || undefined,
          status: 504,
          rawBody: `Orphan debit (${orph.id}) tanpa job aktif > 3 menit; kredit dikembalikan otomatis.`,
          refunded: true,
          deductionStatus: 'refunded'
        });
      }
    }

    if (isPortalCreditsEnabled()) {
      const processedJobIds = new Set(pending.map((p) => p.job_id));
      let pendingRefunds: Array<{ id: string; userId: string; jobId: string }> = [];
      if (!pool) {
        pendingRefunds = Array.from(memCreditLedger.values())
          .filter((r) => r.status === 'refund_pending' && !r.refunded && !processedJobIds.has(r.jobId))
          .slice(0, 5)
          .map((r) => ({ id: r.id, userId: r.userId, jobId: r.jobId }));
      } else {
        const refRes = await pool.query(
          `SELECT id, user_id, job_id FROM qiza_animasi_credit_ledger
           WHERE status = 'refund_pending' AND refunded = FALSE
           ORDER BY updated_at ASC LIMIT 5`
        );
        pendingRefunds = refRes.rows
          .filter((r: any) => !processedJobIds.has(String(r.job_id || '')))
          .map((r: any) => ({
            id: String(r.id),
            userId: String(r.user_id),
            jobId: String(r.job_id || '')
          }));
      }
      for (const pr of pendingRefunds) {
        await refundLedgerOnce({ userId: pr.userId, ledgerId: pr.id, jobId: pr.jobId }).catch(
          () => {}
        );
      }
    }
  } finally {
    isReconcilingJobs = false;
  }
  return processed;
}

let reconcilerTimer: ReturnType<typeof setInterval> | null = null;
function startJobReconciler(): void {
  if (reconcilerTimer) return;
  reconcilerTimer = setInterval(() => {
    void reconcilePendingJobs().catch(() => {});
  }, 18_000);
  if (typeof reconcilerTimer.unref === 'function') {
    reconcilerTimer.unref();
  }
}

const CLIENT_ERROR_RATE_MAP = new Map<string, number[]>();

app.post('/api/studio/client-errors', requireQizaSession, async (req: Request, res: Response) => {
  const student = req.qizaSession!.student;
  const rawJson = JSON.stringify(req.body || {});
  if (rawJson.length > 4096) {
    return res.status(413).json({ error: 'Payload laporan error terlalu besar.' });
  }

  const now = Date.now();
  const timestamps = (CLIENT_ERROR_RATE_MAP.get(student.user_id) || []).filter(
    (t) => now - t < 60_000
  );
  if (timestamps.length >= 10) {
    return res.status(429).json({ error: 'Terlalu banyak laporan error. Coba lagi sebentar.' });
  }
  timestamps.push(now);
  CLIENT_ERROR_RATE_MAP.set(student.user_id, timestamps);

  const step = String(req.body?.step || 'UI').trim().slice(0, 80);
  const route = String(req.body?.route || 'frontend').trim().slice(0, 120);
  const jobId = typeof req.body?.jobId === 'string' ? req.body.jobId.trim().slice(0, 80) : undefined;
  const style = typeof req.body?.style === 'string' ? req.body.style.trim().slice(0, 60) : undefined;
  const action = typeof req.body?.action === 'string' ? req.body.action.trim().slice(0, 80) : undefined;
  const rawMessage = scrubSensitiveText(req.body?.message || req.body?.error || 'Client UI error');
  const rawStack = scrubSensitiveText(req.body?.stack || '');
  const combinedDetail = rawStack ? `${rawMessage} | ${rawStack.slice(0, 400)}` : rawMessage;

  const refId = `ERR-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const createdAt = new Date().toISOString();
  const httpStatus = Number.isFinite(Number(req.body?.status)) ? Number(req.body.status) : 0;
  const errCode = String(req.body?.code || 'CLIENT_UI_ERROR').slice(0, 60);
  const classification = classifyStudioError({
    status: httpStatus,
    rawText: combinedDetail,
    source: 'frontend'
  });
  const telegramConfigured = Boolean(
    (process.env.TELEGRAM_BOT_TOKEN || '').trim() &&
      (process.env.TELEGRAM_CHAT_ID || '').trim()
  );

  await persistErrorLog({
    id: crypto.randomUUID(),
    ref_id: refId,
    source: 'frontend',
    route,
    step,
    creator_id: student.user_id,
    user_name: student.name,
    job_id: jobId || null,
    http_status: httpStatus,
    code: errCode,
    error_user: 'Terjadi kendala pada tampilan studio.',
    error_internal: combinedDetail,
    deduction_status: null,
    category: classification.category,
    auto_retry_attempted: false,
    auto_retry_count: 0,
    resolution_status: telegramConfigured ? 'escalated_telegram' : 'telegram_skipped_no_env',
    action_hint: classification.actionHint,
    created_at: createdAt
  });

  void sendAdminTelegramAlert({
    refId,
    source: 'frontend',
    route,
    step,
    creatorId: student.user_id,
    userName: student.name,
    jobId,
    style,
    action,
    httpStatus,
    code: errCode,
    category: classification.category,
    autoRetryAttempted: false,
    autoRetryCount: 0,
    actionHint: classification.actionHint,
    errorInternal: combinedDetail,
    refunded: false
  });

  return res.status(202).json({ ok: true, refId });
});

app.get('/api/studio/jobs', requireQizaSession, async (req: Request, res: Response) => {
  const student = req.qizaSession!.student;
  const jobs = await listPersistedJobsForCreator(student.user_id, 25);
  return res.json({
    jobs: jobs.map((j) => ({
      job_id: j.job_id,
      creator_id: j.creator_id,
      project_id: j.project_id,
      scene_index: j.scene_index,
      job_type: j.job_type,
      status: j.status,
      idea: j.idea,
      title: j.title,
      style: j.style,
      aspect_ratio: j.aspect_ratio,
      video_url: j.video_url,
      error_user: j.error_user,
      ref_id: j.ref_id,
      refunded: j.refunded,
      delivered_to_project: j.delivered_to_project,
      created_at: j.created_at,
      updated_at: j.updated_at,
      completed_at: j.completed_at
    }))
  });
});

app.post('/api/studio/jobs', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const student = req.qizaSession!.student;
  const body = req.body && typeof req.body === 'object' ? { ...req.body } : {};
  const rawModel = typeof body.model === 'string' && body.model.trim()
    ? body.model.trim()
    : 'veo-3.1-lite-8s-landscape';
  const normalizedModel = rawModel
    .replace(/veo-3\.1-fast/g, 'veo-3.1-lite')
    .replace(/-[46]s-/g, '-8s-');

  const promptText =
    typeof body.prompt === 'string' && body.prompt.trim()
      ? enforceMaxPromptLength(body.prompt.trim(), 1780)
      : '';
  if (!promptText) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/jobs',
      userId: student.user_id,
      status: 400,
      rawBody: 'Prompt tidak boleh kosong.'
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }

  // Server-authoritative cost (never trust client-sent cost/balance)
  const renderCost = Math.max(0, Math.floor(CREDIT_COSTS.RENDER_VIDEO_8S));
  const idempotencyKey =
    (typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()) ||
    (typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()) ||
    crypto.randomUUID();

  const isUnlimited = hasUnlimitedCredits(student);
  let deduction: Awaited<ReturnType<typeof deductCreditsAtomic>>;
  try {
    deduction = await deductCreditsAtomic({
      userId: student.user_id,
      initialCredits: student.credits,
      cost: renderCost,
      idempotencyKey,
      isUnlimited
    });
  } catch (err: any) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/jobs',
      userId: student.user_id,
      status: 500,
      error: err,
      deductionStatus: 'deduction_failed'
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }

  if (!deduction.ok) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/jobs',
      userId: student.user_id,
      status: 402,
      rawBody: `Insufficient credits: balance=${deduction.balanceAfter}, cost=${renderCost}`,
      refunded: false,
      deductionStatus: 'rejected_insufficient_balance'
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }

  // Idempotent replay: if the same idempotencyKey was already submitted (e.g. page refresh),
  // return the existing tracked job instead of double-charging or creating a duplicate render.
  if (deduction.alreadyExists) {
    const existingId = deduction.existingJobId || `pending:${deduction.ledgerId}`;
    const existingJob = await getPersistedJobById(existingId).catch(() => null);
    if (existingJob?.status === 'failed') {
      return res.status(502).json({
        error: existingJob.error_user || 'Video gagal dibuat.',
        code: 'PROVIDER_UNAVAILABLE',
        refId: existingJob.ref_id || 'ERR-REPLAY',
        refunded: Boolean(existingJob.refunded)
      });
    }
    return res.status(200).json({
      job: {
        id: existingJob?.job_id || existingId,
        status: existingJob?.status || 'submitting',
        videoUrl: existingJob?.video_url || null
      },
      balanceAfter: deduction.balanceAfter,
      isUnlimited,
      idempotentReplay: true
    });
  }

  const jobType: 'single' | 'episode_scene' | 'merge' =
    body.jobType === 'episode_scene' || typeof body.sceneIndex === 'number'
      ? 'episode_scene'
      : 'single';
  const pendingJobId = `pending:${deduction.ledgerId}`;
  const jobMeta = {
    creator_id: student.user_id,
    user_name: student.name,
    project_id: typeof body.projectId === 'string' ? body.projectId.trim() : null,
    scene_index: typeof body.sceneIndex === 'number' ? body.sceneIndex : null,
    job_type: jobType,
    idea: typeof body.idea === 'string' ? body.idea.trim().slice(0, 500) : null,
    title: typeof body.title === 'string' ? body.title.trim().slice(0, 200) : null,
    style: typeof body.style === 'string' ? body.style.trim().slice(0, 80) : null,
    aspect_ratio:
      body.aspectRatio === 'portrait' || normalizedModel.includes('portrait')
        ? 'portrait'
        : 'landscape',
    prompt: promptText,
    credit_ledger_id: deduction.ledgerId || null
  };

  // Track attempt in DB BEFORE calling keeps-api so no debit is ever invisible.
  await upsertPersistedJob({
    job_id: pendingJobId,
    ...jobMeta,
    status: 'submitting'
  }).catch(() => {});
  await attachJobIdToLedger(deduction.ledgerId, pendingJobId).catch(() => {});

  const upstreamPayload: Record<string, unknown> = {
    prompt: promptText,
    model: normalizedModel
  };

  if (Number.isInteger(Number(body.seed)) && Number(body.seed) > 0) {
    upstreamPayload.seed = Number(body.seed);
  }
  if (typeof body.sceneIndex === 'number' && Number.isInteger(body.sceneIndex) && body.sceneIndex >= 0) {
    upstreamPayload.sceneIndex = body.sceneIndex;
  }
  if (typeof body.anchorSceneVideoUrl === 'string' && body.anchorSceneVideoUrl.trim()) {
    upstreamPayload.anchorSceneVideoUrl = body.anchorSceneVideoUrl.trim();
  }
  if (typeof body.previousSceneVideoUrl === 'string' && body.previousSceneVideoUrl.trim()) {
    upstreamPayload.previousSceneVideoUrl = body.previousSceneVideoUrl.trim();
  }

  try {
    // Only auto-retry 1x if NO billed/queued job_id was returned and the error is safe pre-job transient/5xx.
    let upstream: globalThis.Response | null = null;
    let text = '';
    let parsed: Record<string, any> = {};
    let jobId = '';
    let lastErr: unknown = null;
    let retriesAttempted = 0;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        upstream = await fetch(`${KEEPS_API_URL}/api/v1/jobs`, {
          method: 'POST',
          headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(upstreamPayload),
          signal: AbortSignal.timeout(45_000)
        });
        text = await upstream.text();
        parsed = parseJsonLoose(text);
        const rawJob =
          parsed?.job && typeof parsed.job === 'object' ? parsed.job : parsed?.data?.job || parsed;
        jobId = typeof rawJob?.id === 'string' ? rawJob.id : '';
        lastErr = null;

        if (upstream.ok && jobId) {
          break;
        }
        // Never retry if upstream already returned a jobId, non-transient 4xx, or non-retryable category (e.g. UPSTREAM_CAPTCHA_FAILED).
        const classified = classifyStudioError({
          status: upstream.status,
          rawText: text
        });
        const isSafePreJobTransient =
          !jobId &&
          classified.retryable &&
          (upstream.status === 502 || upstream.status === 503 || upstream.status === 504);
        if (!isSafePreJobTransient || attempt >= 2) {
          break;
        }
      } catch (err: any) {
        upstream = null;
        lastErr = err;
        jobId = '';
        if (attempt >= 2) break;
      }
      retriesAttempted += 1;
      await new Promise((r) => setTimeout(r, 1200));
    }

    if (lastErr || !upstream || !upstream.ok || !jobId) {
      const refund = await refundLedgerOnce({
        userId: student.user_id,
        ledgerId: deduction.ledgerId
      }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
      const errStatus = upstream ? (!upstream.ok ? upstream.status : 502) : 502;
      const sanitized = sanitizeStudioError({
        route: 'POST /api/studio/jobs',
        userId: student.user_id,
        userName: student.name,
        style: typeof body.style === 'string' ? body.style.trim().slice(0, 80) : undefined,
        jobId: jobId || pendingJobId,
        status: errStatus,
        rawBody: lastErr
          ? undefined
          : parsed && Object.keys(parsed).length > 0
          ? parsed
          : text || 'Missing job id',
        error: lastErr || undefined,
        refunded: refund.refunded,
        deductionStatus: refund.refunded ? 'refunded' : 'no_charge_or_already_refunded',
        autoRetryAttempted: retriesAttempted > 0,
        autoRetryCount: retriesAttempted,
        retryOutcome: retriesAttempted > 0 ? 'failed_after_retry' : undefined
      });
      await markPersistedJobFailed({
        jobId: pendingJobId,
        errorUser: sanitized.body.error,
        errorInternal: sanitized.rawError,
        refId: sanitized.body.refId,
        refunded: sanitized.body.refunded
      }).catch(() => {});
      return res.status(sanitized.httpStatus).json(sanitized.body);
    }

    const rawJob =
      parsed?.job && typeof parsed.job === 'object' ? parsed.job : parsed?.data?.job || parsed;
    if (retriesAttempted > 0) {
      recordAutoResolvedEvent({
        route: 'POST /api/studio/jobs',
        userId: student.user_id,
        userName: student.name,
        jobId,
        category: 'TRANSIENT_NETWORK',
        autoRetryCount: retriesAttempted,
        detail: `Create job berhasil setelah ${retriesAttempted}x pre-job auto-retry tanpa kredit ganda.`
      });
    }

    await attachJobIdToLedger(deduction.ledgerId, jobId).catch(() => {});

    const nextStatus = normalizeJobStatus(rawJob?.status);
    const promoted = await promotePendingJob(pendingJobId, jobId, nextStatus).catch(() => false);
    if (!promoted) {
      await upsertPersistedJob({
        job_id: jobId,
        ...jobMeta,
        status: nextStatus
      }).catch(() => {});
    }

    return res.status(upstream.status).json({
      ...parsed,
      balanceAfter: deduction.balanceAfter,
      isUnlimited
    });
  } catch (err: any) {
    const refund = await refundLedgerOnce({
      userId: student.user_id,
      ledgerId: deduction.ledgerId
    }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/jobs',
      userId: student.user_id,
      jobId: pendingJobId,
      status: 502,
      error: err,
      refunded: refund.refunded,
      deductionStatus: refund.refunded ? 'refunded' : 'no_charge_or_already_refunded'
    });
    await markPersistedJobFailed({
      jobId: pendingJobId,
      errorUser: sanitized.body.error,
      errorInternal: sanitized.rawError,
      refId: sanitized.body.refId,
      refunded: sanitized.body.refunded
    }).catch(() => {});
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }
});

app.get('/api/studio/jobs/:id', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const student = req.qizaSession!.student;
  const rawJobId = String(req.params.id);
  const id = encodeURIComponent(rawJobId);

  const existingRecord = await getPersistedJobById(rawJobId).catch(() => null);
  if (
    existingRecord &&
    existingRecord.creator_id !== student.user_id &&
    !hasAdminAccess(student, req)
  ) {
    return res.status(403).json({ error: 'Akses ditolak untuk job video ini.' });
  }

  try {
    const upstream = await fetch(`${KEEPS_API_URL}/api/v1/jobs/${id}`, {
      method: 'GET',
      headers: buildKeepsHeaders()
    });
    const text = await upstream.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }

    if (!upstream.ok) {
      const shouldRefund = upstream.status >= 500 || upstream.status === 404;
      const refund = shouldRefund
        ? await refundLedgerOnce({ userId: student.user_id, jobId: rawJobId }).catch(() => ({
            refunded: false,
            balanceAfter: student.credits
          }))
        : { refunded: false, balanceAfter: student.credits };
      const sanitized = sanitizeStudioError({
        route: 'GET /api/studio/jobs/:id',
        userId: student.user_id,
        userName: student.name,
        jobId: rawJobId,
        style: existingRecord?.style || undefined,
        status: upstream.status,
        rawBody: parsed && Object.keys(parsed).length > 0 ? parsed : text,
        refunded: refund.refunded
      });
      await markPersistedJobFailed({
        jobId: rawJobId,
        errorUser: sanitized.body.error,
        errorInternal: sanitized.rawError,
        refId: sanitized.body.refId,
        refunded: sanitized.body.refunded
      }).catch(() => {});
      return res.status(sanitized.httpStatus).json(sanitized.body);
    }

    const jobObj =
      parsed?.job && typeof parsed.job === 'object'
        ? parsed.job
        : parsed?.data?.job && typeof parsed.data.job === 'object'
        ? parsed.data.job
        : parsed;

    const statusStr = String(jobObj?.status || '').toLowerCase();
    if (statusStr === 'failed' || statusStr === 'error') {
      const refund = await refundLedgerOnce({
        userId: student.user_id,
        jobId: rawJobId
      }).catch(() => ({ refunded: false, balanceAfter: student.credits }));
      const sanitized = sanitizeStudioError({
        route: 'GET /api/studio/jobs/:id',
        userId: student.user_id,
        userName: student.name,
        jobId: rawJobId,
        style: existingRecord?.style || undefined,
        status: 502,
        rawBody: jobObj?.error || parsed?.error || 'Job failed',
        refunded: refund.refunded,
        deductionStatus: refund.refunded ? 'refunded' : 'already_refunded_or_zero'
      });
      await markPersistedJobFailed({
        jobId: rawJobId,
        errorUser: sanitized.body.error,
        errorInternal: sanitized.rawError,
        refId: sanitized.body.refId,
        refunded: sanitized.body.refunded
      }).catch(() => {});

      return res.json({
        job: {
          ...jobObj,
          id: jobObj?.id || rawJobId,
          status: 'failed',
          error: sanitized.body.error,
          refId: sanitized.body.refId,
          refunded: sanitized.body.refunded,
          balanceAfter: refund.balanceAfter
        }
      });
    }

    const normalizedNext = normalizeJobStatus(jobObj?.status);
    if (normalizedNext === 'completed') {
      await markPersistedJobCompleted(rawJobId, extractVideoUrlFromJob(jobObj)).catch(() => {});
    } else if (existingRecord && normalizedNext !== existingRecord.status) {
      if (memJobsMap.has(rawJobId)) {
        memJobsMap.get(rawJobId)!.status = normalizedNext;
      }
      if (pool) {
        await pool
          .query(`UPDATE qiza_animasi_jobs SET status = $2, updated_at = NOW() WHERE job_id = $1`, [
            rawJobId,
            normalizedNext
          ])
          .catch(() => {});
      }
    }

    return res.status(upstream.status).json(parsed);
  } catch (err: any) {
    const sanitized = sanitizeStudioError({
      route: 'GET /api/studio/jobs/:id',
      userId: student.user_id,
      jobId: rawJobId,
      status: 502,
      error: err
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }
});

app.delete('/api/studio/jobs/:id', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const id = encodeURIComponent(String(req.params.id));
  await forwardJsonProxy(
    res,
    `${KEEPS_API_URL}/api/v1/jobs/${id}`,
    {
      method: 'DELETE',
      headers: buildKeepsHeaders()
    },
    { route: 'DELETE /api/studio/jobs/:id', userId: req.qizaSession?.student.user_id, jobId: String(req.params.id) }
  );
});

app.post('/api/studio/videos/merge', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const student = req.qizaSession!.student;
  const fileNames = Array.isArray(req.body?.fileNames) ? req.body.fileNames : [];
  if (fileNames.length < 2) {
    return res.status(400).json({
      error: 'Pilih minimal 2 video adegan untuk digabungkan menjadi 1 film.'
    });
  }
  const mergeCost = Math.max(0, Math.floor(CREDIT_COSTS.MERGE_SCENES));
  const idempotencyKey =
    (typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()) ||
    crypto.randomUUID();
  const deduction = await deductCreditsAtomic({
    userId: student.user_id,
    initialCredits: student.credits,
    cost: mergeCost,
    idempotencyKey,
    isUnlimited: hasUnlimitedCredits(student)
  });
  if (!deduction.ok) {
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/videos/merge',
      userId: student.user_id,
      status: 402,
      rawBody: `Insufficient credits for merge: balance=${deduction.balanceAfter}, cost=${mergeCost}`
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }
  try {
    const upstream = await fetch(`${KEEPS_API_URL}/api/v1/videos/merge`, {
      method: 'POST',
      headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ fileNames })
    });
    const text = await upstream.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }
    if (!upstream.ok) {
      const refund = await refundLedgerOnce({
        userId: student.user_id,
        ledgerId: deduction.ledgerId
      }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
      const sanitized = sanitizeStudioError({
        route: 'POST /api/studio/videos/merge',
        userId: student.user_id,
        status: upstream.status,
        rawBody: parsed && Object.keys(parsed).length > 0 ? parsed : text,
        refunded: refund.refunded
      });
      return res.status(sanitized.httpStatus).json(sanitized.body);
    }
    return res.status(upstream.status).json({ ...parsed, balanceAfter: deduction.balanceAfter });
  } catch (err: any) {
    const refund = await refundLedgerOnce({
      userId: student.user_id,
      ledgerId: deduction.ledgerId
    }).catch(() => ({ refunded: false, balanceAfter: deduction.balanceAfter }));
    const sanitized = sanitizeStudioError({
      route: 'POST /api/studio/videos/merge',
      userId: student.user_id,
      status: 502,
      error: err,
      refunded: refund.refunded
    });
    return res.status(sanitized.httpStatus).json(sanitized.body);
  }
});

app.get('/api/studio/videos/:filename', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const filename = encodeURIComponent(String(req.params.filename));
  const upstreamHeaders = buildKeepsHeaders();
  if (req.headers.range) {
    upstreamHeaders['Range'] = String(req.headers.range);
  }

  try {
    const upstream = await fetch(`${KEEPS_API_URL}/api/v1/videos/${filename}`, {
      method: 'GET',
      headers: upstreamHeaders
    });

    if (!upstream.ok && upstream.status !== 206) {
      const errText = await upstream.text().catch(() => '');
      return res
        .status(upstream.status)
        .setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json')
        .send(errText || JSON.stringify({ error: 'Video tidak ditemukan di server studio.' }));
    }

    const forwardHeaderKeys = [
      'content-type',
      'content-range',
      'accept-ranges',
      'content-length'
    ];
    for (const headerKey of forwardHeaderKeys) {
      const val = upstream.headers.get(headerKey);
      if (val) {
        res.setHeader(headerKey, val);
      }
    }

    res.status(upstream.status);

    if (upstream.body) {
      const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeWebReadableStream);
      nodeStream.on('error', (streamErr) => {
        console.error('[Video Stream Error]', streamErr);
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } else {
      res.end();
    }
  } catch (err: any) {
    console.error('[Video Proxy Error]', err);
    res.status(502).json({
      error: 'Gagal mengalirkan video dari server studio.',
      details: err?.message
    });
  }
});

// ==========================================
// 6. ENDPOINT PROYEK SISWA (NEON POSTGRESQL)
// ==========================================
app.get('/api/projects', requireQizaSession, async (req: Request, res: Response) => {
  if (!pool) {
    return res.json({ projects: [], storageAvailable: false });
  }

  try {
    const userId = req.qizaSession!.student.user_id;
    const result = await pool.query(
      `SELECT id, user_id, title, character_bible, scenes, credits_spent, created_at, updated_at
       FROM qiza_animasi_projects
       WHERE user_id = $1
       ORDER BY updated_at DESC`,
      [userId]
    );
    return res.json({ projects: result.rows, storageAvailable: true });
  } catch (err: any) {
    console.error('[DB] GET /api/projects error:', err);
    return res.status(500).json({ error: 'Gagal mengambil daftar karya dari database.' });
  }
});

app.post('/api/projects', requireQizaSession, async (req: Request, res: Response) => {
  if (!pool) {
    return res.status(503).json({
      error: 'Database PostgreSQL belum terhubung (DATABASE_URL kosong).'
    });
  }

  try {
    const userId = req.qizaSession!.student.user_id;
    const rawId = req.body?.id;
    const projectId = isValidUuid(rawId) ? rawId : crypto.randomUUID();
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 200)
        : 'Proyek Animasi Tanpa Judul';
    const characterBible =
      req.body?.character_bible === null || req.body?.character_bible === undefined
        ? null
        : typeof req.body.character_bible === 'string'
        ? req.body.character_bible
        : JSON.stringify(req.body.character_bible);
    const scenes = Array.isArray(req.body?.scenes) ? req.body.scenes : [];
    const creditsSpent = Number.isFinite(Number(req.body?.credits_spent))
      ? Math.max(0, Math.floor(Number(req.body.credits_spent)))
      : 0;

    // Pastikan jika ID sudah ada, hanya pemilik yang sama yang boleh memperbarui
    if (isValidUuid(rawId)) {
      const existing = await pool.query(
        `SELECT user_id FROM qiza_animasi_projects WHERE id = $1`,
        [projectId]
      );
      if (existing.rows.length > 0 && existing.rows[0].user_id !== userId) {
        return res.status(403).json({ error: 'Akses ditolak untuk proyek ini.' });
      }
    }

    const upsert = await pool.query(
      `INSERT INTO qiza_animasi_projects (id, user_id, title, character_bible, scenes, credits_spent)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)
       ON CONFLICT (id) DO UPDATE SET
         title = EXCLUDED.title,
         character_bible = EXCLUDED.character_bible,
         scenes = EXCLUDED.scenes,
         credits_spent = EXCLUDED.credits_spent,
         updated_at = NOW()
       WHERE qiza_animasi_projects.user_id = EXCLUDED.user_id
       RETURNING id, user_id, title, character_bible, scenes, credits_spent, created_at, updated_at`,
      [projectId, userId, title, characterBible, JSON.stringify(scenes), creditsSpent]
    );

    return res.status(200).json({ project: upsert.rows[0] });
  } catch (err: any) {
    console.error('[DB] POST /api/projects error:', err);
    return res.status(500).json({ error: 'Gagal menyimpan proyek ke database.' });
  }
});

app.delete('/api/projects/:id', requireQizaSession, async (req: Request, res: Response) => {
  if (!pool) {
    return res.status(503).json({
      error: 'Database PostgreSQL belum terhubung.'
    });
  }

  const projectId = String(req.params.id);
  if (!isValidUuid(projectId)) {
    return res.status(400).json({ error: 'ID proyek tidak valid.' });
  }

  try {
    const userId = req.qizaSession!.student.user_id;
    const deleted = await pool.query(
      `DELETE FROM qiza_animasi_projects WHERE id = $1 AND user_id = $2 RETURNING id`,
      [projectId, userId]
    );
    if (deleted.rows.length === 0) {
      return res.status(404).json({ error: 'Proyek tidak ditemukan.' });
    }
    return res.json({ ok: true, id: projectId });
  } catch (err: any) {
    console.error('[DB] DELETE /api/projects/:id error:', err);
    return res.status(500).json({ error: 'Gagal menghapus proyek.' });
  }
});

// ==========================================
// 7. VITE DEV MIDDLEWARE / PRODUCTION SPA
// ==========================================
async function startServer() {
  await initializeDatabase();

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');

    app.use(express.static(distPath, { index: false }));

    // SPA fallback (hanya rute non-/api, termasuk /sso-callback) dengan header anti-cache pada index.html
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(indexHtmlPath);
    });
  }

  startJobReconciler();

  console.log(
    `[Credits] Mode: ${isPortalCreditsEnabled() ? 'PORTAL_CENTRAL' : 'LOCAL_LEGACY'}`
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Server] Keeps & Kids AI Animation Studio (animasi.qiza.my.id) berjalan di port ${PORT}`
    );
  });
}

export function __seedMemLedgerForTest(entry: {
  id: string;
  userId: string;
  cost: number;
  createdAt: number;
  jobId?: string;
}): void {
  memCreditLedger.set(entry.id, {
    id: entry.id,
    userId: entry.userId,
    idempotencyKey: `test-idem-${entry.id}`,
    jobId: entry.jobId ?? '',
    cost: entry.cost,
    status: 'deducted',
    refunded: false,
    createdAt: entry.createdAt
  });
}

startServer();
