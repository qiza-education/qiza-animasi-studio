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
const DEV_BYPASS_SSO = !IS_PRODUCTION && process.env.DEV_BYPASS_SSO === 'true';

const SESSION_COOKIE_NAME = 'qiza_animasi_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam
const APP_SLUG = 'animasi-ai';
const SSO_ISS = 'portal.qiza.my.id';
const SSO_AUD = 'animasi.qiza.my.id';

export interface QizaStudentProfile {
  user_id: string;
  name: string;
  jenjang?: string;
  kelas?: string;
  plan?: string;
  credits: number;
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
    `);
    console.log('[DB] Tabel qiza_animasi_projects siap di Neon PostgreSQL.');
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
    const student: QizaStudentProfile = {
      user_id: String(rawUser.user_id || rawUser.id || rawUser.sub || ''),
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

    return res.json({
      authenticated: true,
      student,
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

app.get('/api/sso/me', (req: Request, res: Response) => {
  const session = extractSessionFromRequest(req);
  if (session) {
    return res.json({
      authenticated: true,
      student: session.student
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
    const devSession: QizaSessionData = {
      ssoToken: 'dev-bypass-token',
      student: devStudent,
      iat: now,
      exp: now + SESSION_TTL_MS
    };
    const signedSession = signSessionToken(devSession);
    setSessionCookie(res, signedSession);
    return res.json({
      authenticated: true,
      student: devStudent,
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
  init: RequestInit
): Promise<void> {
  try {
    const upstream = await fetch(targetUrl, init);
    const text = await upstream.text();
    const contentType = upstream.headers.get('content-type') || '';

    if (contentType.includes('application/json')) {
      res.status(upstream.status).setHeader('Content-Type', contentType).send(text || '{}');
      return;
    }

    // Jika upstream mengembalikan non-JSON (mis. halaman HTML 502/504 atau teks kosong)
    try {
      const parsed = text ? JSON.parse(text) : {};
      res.status(upstream.status).json(parsed);
    } catch {
      const fallbackError = upstream.ok
        ? { ok: true, raw: text }
        : {
            error: `Server mesin video mengembalikan respons non-JSON (HTTP ${upstream.status}).`
          };
      res.status(upstream.status).json(fallbackError);
    }
  } catch (err: any) {
    console.error(`[Proxy Error] ${targetUrl}:`, err);
    res.status(502).json({
      error: 'Mesin studio video (keeps-api) sedang tidak terjangkau. Pastikan layanan video aktif.',
      details: err?.message
    });
  }
}

const STYLE_RENDER_PROFILES: Record<string, string> = {
  cartoon3d:
    'Pixar-inspired 3D feature animation, soft global illumination, subsurface skin scattering, tactile fabric textures, expressive facial animation, shallow depth of field',
  adventureAnime:
    'Studio Ghibli and theatrical 2D anime style, hand-painted gouache backgrounds, crisp cel-shaded characters, golden volumetric sunbeams, vibrant sky palette',
  claymation:
    'Handcrafted Aardman-style stop-motion claymation, subtle fingerprint textures on matte polymer clay, miniature studio key lighting, charming physical depth',
  watercolorStorybook:
    'Hand-painted watercolor and fine ink storybook animation, textured cold-press cotton paper grain, gentle luminous pigment washes, warm nostalgic lighting',
  toyBlocks:
    'Stop-motion interlocking plastic brick and wooden toy miniature world, glossy ABS plastic specular highlights, tilt-shift macro lens look, bright playful studio lighting'
};

const DEFAULT_STYLE_RENDER_PROFILE =
  'High-craft theatrical 3D and 2D hybrid family animation, warm cinematic global illumination, expressive character silhouette, rich surface textures, shallow depth of field';

function resolveStyleRenderProfile(styleInput: string): string {
  const s = styleInput.toLowerCase().trim();
  if (s === 'cartoon3d' || s.includes('pixar') || s.includes('kartun 3d') || s.includes('3d')) {
    return STYLE_RENDER_PROFILES.cartoon3d;
  }
  if (s === 'adventureanime' || s.includes('anime') || s.includes('ghibli')) {
    return STYLE_RENDER_PROFILES.adventureAnime;
  }
  if (s === 'claymation' || s.includes('clay') || s.includes('stop-motion')) {
    return STYLE_RENDER_PROFILES.claymation;
  }
  if (s === 'watercolorstorybook' || s.includes('watercolor') || s.includes('cat air') || s.includes('dongeng')) {
    return STYLE_RENDER_PROFILES.watercolorStorybook;
  }
  if (s === 'toyblocks' || s.includes('toy') || s.includes('brick') || s.includes('balok')) {
    return STYLE_RENDER_PROFILES.toyBlocks;
  }
  return DEFAULT_STYLE_RENDER_PROFILE;
}

type VoiceSpeechMode = 'on_screen_lip_sync' | 'off_screen_narration' | 'instrumental';

interface VoiceAcousticProfile {
  speechMode: VoiceSpeechMode;
  signature: string;
}

const FACELESS_CHARACTER_DIRECTIVE =
  'Islamic faceless character design, smooth blank face with zero eyes, no eyebrows, no nose, no mouth; emotion via body posture and gestures';

const NO_MUSIC_DIRECTIVE =
  'AUDIO RULE: Dry close-mic spoken voiceover and subtle natural foley SFX only (footsteps, wind, water, birds, cloth rustle). Zero background music, zero musical score, zero instruments, zero singing/humming/whistling, zero chimes or rhythmic beats; clean silence between spoken lines.';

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
  return `${sliced.slice(0, safeEnd).replace(/[,;:\s]+$/, '')}.`;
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
      /\b(background\s+music|musical\s+score|bgm|music|musical|soundtrack|score|orchestra|orchestral|melody|melodic|song|songs|singing|jingle|lullaby|nasheed|humming|whistling|chime|chimes|bell|bells|piano|guitar|ukulele|violin|strings|flute|harp|drums|drumbeat|percussion|beat|beats|rhythm|rhythmic|synth|synthesizer|instrumental|upbeat|tune|tunes|acoustic)\b/gi,
      ''
    )
    .replace(/\b(and|with|plus|or)\s*(?=[,.;:!?]|$)/gi, '')
    .replace(/\s*,\s*,+/g, ',')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:]+|[\s,.;:]+$/g, '')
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
  return VOICE_ACOUSTIC_PROFILES.anak_ceria;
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

function buildCharacterVisualDna(
  bible: unknown,
  fallbackIdea: string,
  facelessCharacter = false
): string {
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
    base = facelessCharacter
      ? `a cheerful 7-year-old Indonesian child hero inspired by "${cleanProseFragment(fallbackIdea)}", with short messy dark hair, wearing a bright yellow hoodie with a small star patch, navy blue shorts, and red sneakers`
      : `a cheerful 7-year-old Indonesian child hero inspired by "${cleanProseFragment(fallbackIdea)}", with short messy dark hair, large expressive dark brown eyes, wearing a bright yellow hoodie with a small star patch, navy blue shorts, and red sneakers`;
  }

  if (facelessCharacter) {
    const sanitized = stripFacialFeatureTerms(base);
    return `${sanitized}, ${FACELESS_CHARACTER_DIRECTIVE}`;
  }
  return base;
}

function buildWorldVisualDna(
  rawWorldSetting: unknown,
  fallbackIdea: string,
  mood: string
): string {
  const cleaned = cleanProseFragment(rawWorldSetting);
  if (cleaned.length >= 20) return cleaned;
  const moodText = cleanProseFragment(mood).toLowerCase() || 'cheerful';
  return `a cohesive sunlit world inspired by "${cleanProseFragment(fallbackIdea)}" with a vibrant pastel sky palette, consistent background landmarks, and warm ${moodText} daylight`;
}

interface BuildCinematicVeoPromptParams {
  mode: 'single' | 'episode';
  duration: 4 | 6 | 8;
  aspectRatio: 'landscape' | 'portrait';
  style: string;
  voice: string;
  mood: string;
  facelessCharacter?: boolean;
  noMusic?: boolean;
  characterVisualLock: string;
  worldVisualLock: string;
  cameraFraming: string;
  actionDescription: string;
  continuityBridge?: string;
  dialogue?: string;
  sfxAndMusic?: string;
}

function buildCinematicVeoPrompt(params: BuildCinematicVeoPromptParams): string {
  const MAX_PROMPT_CHARS = 1600;
  const aspectText =
    params.aspectRatio === 'landscape' ? '16:9 widescreen' : '9:16 vertical';
  const rawStyleProfile = resolveStyleRenderProfile(params.style);
  const styleWithoutFace = params.facelessCharacter
    ? stripFacialFeatureTerms(rawStyleProfile)
    : rawStyleProfile;
  const styleProfile = params.noMusic
    ? stripMusicTerms(styleWithoutFace)
    : styleWithoutFace;
  const voiceProfile = resolveVoiceAcousticProfile(params.voice);
  const voiceSignature = params.noMusic
    ? stripMusicTerms(voiceProfile.signature)
    : voiceProfile.signature;
  const camera = cleanProseFragment(params.cameraFraming) || 'Smooth eye-level shot';
  const rawCharDna = cleanProseFragment(params.characterVisualLock);
  const charDna = params.facelessCharacter
    ? rawCharDna.includes('Islamic faceless character design')
      ? rawCharDna
      : `${stripFacialFeatureTerms(rawCharDna)}, ${FACELESS_CHARACTER_DIRECTIVE}`
    : rawCharDna;
  const worldDna = cleanProseFragment(params.worldVisualLock);
  const bridge = params.continuityBridge ? cleanProseFragment(params.continuityBridge) : '';
  const rawAction = cleanProseFragment(params.actionDescription);
  const dedupedRawAction = rawCharDna
    ? rawAction.split(rawCharDna).join('The subject').replace(/\s+/g, ' ').trim()
    : rawAction;
  const actionNoFace = params.facelessCharacter
    ? stripFacialFeatureTerms(dedupedRawAction)
    : dedupedRawAction;
  const action = params.noMusic ? stripMusicTerms(actionNoFace) : actionNoFace;
  const cleanedDialogue = trimDialogueForDuration(params.dialogue || '', params.duration);
  const rawSfx = cleanProseFragment(params.sfxAndMusic);
  const sanitizedSfx = params.noMusic ? stripMusicTerms(rawSfx) : rawSfx;
  const cleanedSfx = params.noMusic
    ? sanitizedSfx && sanitizedSfx.length >= 6
      ? sanitizedSfx
      : 'subtle natural foley (footsteps, wind, birds, cloth rustle)'
    : sanitizedSfx ||
      `light ${cleanProseFragment(params.mood).toLowerCase() || 'cheerful'} music and soft ambient SFX`;

  const opener = `A ${aspectText} ${camera.charAt(0).toLowerCase() + camera.slice(1)} captures ${charDna} in ${worldDna}.`;
  const styleSentence = `Style: ${styleProfile}.`;

  let audioSentence = params.noMusic
    ? `Natural SFX: ${cleanedSfx}. ${NO_MUSIC_DIRECTIVE}`
    : `Music/SFX: ${cleanedSfx}.`;
  if (params.facelessCharacter && voiceProfile.speechMode !== 'instrumental' && cleanedDialogue) {
    audioSentence = `Close-mic voiceover (zero mouth movement) in ${voiceSignature}: "${cleanedDialogue}". ${
      params.noMusic ? `Natural SFX: ${cleanedSfx}. ${NO_MUSIC_DIRECTIVE}` : `SFX: ${cleanedSfx}.`
    }`;
  } else if (voiceProfile.speechMode === 'on_screen_lip_sync' && cleanedDialogue) {
    audioSentence = `On-screen voice with lip-sync in ${voiceSignature}: "${cleanedDialogue}". ${
      params.noMusic ? `Natural SFX: ${cleanedSfx}. ${NO_MUSIC_DIRECTIVE}` : `SFX: ${cleanedSfx}.`
    }`;
  } else if (voiceProfile.speechMode === 'off_screen_narration' && cleanedDialogue) {
    audioSentence = `Off-screen narration in ${voiceSignature}: "${cleanedDialogue}". ${
      params.noMusic ? `Natural SFX: ${cleanedSfx}. ${NO_MUSIC_DIRECTIVE}` : `SFX: ${cleanedSfx}.`
    }`;
  } else if (voiceProfile.speechMode !== 'instrumental') {
    audioSentence = params.noMusic
      ? `Natural SFX: ${cleanedSfx}. ${NO_MUSIC_DIRECTIVE}`
      : `SFX: ${cleanedSfx}.`;
  }

  const qualityAnchor = params.facelessCharacter
    ? 'Smooth 24fps, consistent proportions, blank faceless head throughout.'
    : 'Smooth 24fps, consistent proportions, clean silhouette.';

  const motionSentence = bridge ? `${bridge} ${action}` : action;
  const normalizedMotion = motionSentence.endsWith('.') ? motionSentence : `${motionSentence}.`;

  const fullPrompt = [opener, normalizedMotion, styleSentence, audioSentence, qualityAnchor]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (fullPrompt.length <= MAX_PROMPT_CHARS) {
    return fullPrompt;
  }

  // Trim secondary action/style prose first while keeping character DNA & audio intact
  const coreFixedLength = opener.length + audioSentence.length + qualityAnchor.length + 12;
  const remainingForMiddle = Math.max(80, MAX_PROMPT_CHARS - coreFixedLength);
  const trimmedMotion = enforceMaxPromptLength(normalizedMotion, Math.floor(remainingForMiddle * 0.55));
  const trimmedStyle = enforceMaxPromptLength(styleSentence, Math.floor(remainingForMiddle * 0.45));

  return enforceMaxPromptLength(
    [opener, trimmedMotion, trimmedStyle, audioSentence, qualityAnchor]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),
    MAX_PROMPT_CHARS
  );
}

app.post('/api/studio/prompts/enhance', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;

  const body = req.body && typeof req.body === 'object' ? { ...req.body } : {};
  const mode: 'single' | 'episode' = body.mode === 'episode' ? 'episode' : 'single';
  const facelessCharacter = Boolean(body.facelessCharacter);
  const noMusic = Boolean(body.noMusic);
  const duration = 8 as const;
  const aspectRatio: 'landscape' | 'portrait' =
    body.aspectRatio === 'portrait' ? 'portrait' : 'landscape';
  const style = String(body.style || '3D Pixar Cartoon');
  const voice = String(body.voice || 'Anak Indonesia Ceria');
  const mood = String(body.mood || 'Ceria & Lucu');
  const fallbackModel = `veo-3.1-lite-8s-${aspectRatio}`;

  const rawIdea = String(body.idea || '').trim();
  const noMusicRule = noMusic
    ? ' Strictly no background music, BGM, melody, or instrument cues; output only spoken dialogue/narration and concrete natural foley/ambience.'
    : '';
  const singleShotGuide =
    mode === 'single' && rawIdea
      ? `${rawIdea} — Focus on one self-contained 8-second shot with smooth opening motion, clear core action, and a warm closing expression with natural dialogue.${noMusicRule}`
      : rawIdea;

  try {
    const upstream = await fetch(`${KEEPS_API_URL}/api/v1/prompts/enhance`, {
      method: 'POST',
      headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ...body,
        duration,
        mode,
        idea: singleShotGuide
      })
    });

    const text = await upstream.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }

    if (!upstream.ok) {
      return res.status(upstream.status).json(
        parsed && Object.keys(parsed).length > 0
          ? parsed
          : { error: `Server mesin video mengembalikan respons non-JSON (HTTP ${upstream.status}).` }
      );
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
      facelessCharacter
    );
    const worldLock = buildWorldVisualDna(sb.world_setting, rawIdea, mood);
    const cameraFraming =
      cleanProseFragment(sb.camera) ||
      'Expressive eye-level medium shot with smooth gentle tracking';
    const rawActionDesc =
      cleanProseFragment(sb.action) ||
      `The character performs one clear, joyful action based on "${cleanProseFragment(rawIdea)}" from start to finish.`;
    const actionDesc = noMusic ? stripMusicTerms(rawActionDesc) : rawActionDesc;
    const sbAudio = sb.audio && typeof sb.audio === 'object' ? (sb.audio as Record<string, any>) : {};
    const dialogueText = trimDialogueForDuration(
      cleanProseFragment(sbAudio.dialogue),
      duration
    );
    const rawSfxText = cleanProseFragment(sbAudio.sfx_and_music);
    const sfxText = noMusic
      ? stripMusicTerms(rawSfxText) || 'Efek suara alam lembut (angin, langkah kaki, burung)'
      : rawSfxText;

    const compiledVeoPrompt = buildCinematicVeoPrompt({
      mode,
      duration,
      aspectRatio,
      style,
      voice,
      mood,
      facelessCharacter,
      noMusic,
      characterVisualLock: charLock,
      worldVisualLock: worldLock,
      cameraFraming,
      actionDescription: actionDesc,
      dialogue: dialogueText,
      sfxAndMusic: sfxText
    });

    const baseVisualStyle = facelessCharacter
      ? stripFacialFeatureTerms(resolveStyleRenderProfile(style))
      : resolveStyleRenderProfile(style);

    return res.json({
      ...parsed,
      storyboard: {
        ...sb,
        production_mode: mode,
        faceless_character: facelessCharacter,
        no_music: noMusic,
        visual_style: noMusic ? stripMusicTerms(baseVisualStyle) : baseVisualStyle,
        camera: cameraFraming,
        action: actionDesc,
        world_setting: worldLock,
        audio: {
          voice_type: voice,
          dialogue: dialogueText || '-',
          sfx_and_music: sfxText || `Musik ceria suasana ${mood}`
        },
        compiled_veo_prompt: compiledVeoPrompt
      },
      recommendedModel: rawRecModel,
      meta: {
        ...(parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {}),
        production_mode: mode
      }
    });
  } catch (err: any) {
    console.error('[Proxy Error] /api/studio/prompts/enhance:', err);
    return res.status(502).json({
      error: 'Mesin studio video (keeps-api) sedang tidak terjangkau. Pastikan layanan video aktif.',
      details: err?.message
    });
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
  const voice = String(req.body?.voice || 'Anak Indonesia Ceria');
  const mood = String(req.body?.mood || 'Ceria & Lucu');
  const facelessCharacter = Boolean(req.body?.facelessCharacter);
  const noMusic = Boolean(req.body?.noMusic);
  const recommendedModel = `veo-3.1-lite-8s-${aspectRatio}`;

  let baseSb: Record<string, any> = {};
  let runningBible: unknown = req.body?.previousCharacterBible ?? null;

  try {
    const episodeEnhanceIdea = noMusic
      ? `${rawIdea} — Strictly no background music, BGM, melody, or instrument cues; output only spoken dialogue/narration and concrete natural foley/ambience.`
      : rawIdea;
    const upstream = await fetch(`${KEEPS_API_URL}/api/v1/prompts/enhance`, {
      method: 'POST',
      headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        idea: episodeEnhanceIdea,
        style,
        voice,
        mood,
        duration,
        aspectRatio,
        previousCharacterBible: runningBible
      })
    });

    const text = await upstream.text();
    let parsed: Record<string, any> = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }

    if (upstream.ok) {
      baseSb = (parsed.storyboard && typeof parsed.storyboard === 'object'
        ? parsed.storyboard
        : parsed) as Record<string, any>;

      if (baseSb.safety_passed === false) {
        return res.json({
          title: String(baseSb.title || 'Cerita Episode'),
          safety_passed: false,
          safety_reason:
            baseSb.safety_reason ||
            'Cerita ini mengandung bagian yang belum cocok untuk film animasi anak-anak.',
          character_bible: runningBible,
          world_setting: '',
          recommendedModel,
          production_mode: 'episode',
          scenes: []
        });
      }

      if (baseSb.character_bible !== undefined && baseSb.character_bible !== null) {
        runningBible = baseSb.character_bible;
      }
    } else {
      console.warn(
        `[Episode Storyboard] keeps-api /api/v1/prompts/enhance returned HTTP ${upstream.status}; composing serialized storyboard locally.`
      );
    }
  } catch (err: any) {
    console.warn('[Episode Storyboard] Fallback local composition:', err?.message);
  }

  const episodeTitle =
    typeof baseSb.title === 'string' && baseSb.title.trim()
      ? baseSb.title.trim()
      : 'Episode Petualangan Animasi';
  const episodeSeed = Math.floor(100000 + Math.random() * 900000);
  const rawVisualStyle = resolveStyleRenderProfile(style);
  const visualStyleNoFace = facelessCharacter
    ? stripFacialFeatureTerms(rawVisualStyle)
    : rawVisualStyle;
  const visualStyle = noMusic ? stripMusicTerms(visualStyleNoFace) : visualStyleNoFace;
  const characterVisualDna = buildCharacterVisualDna(runningBible, rawIdea, facelessCharacter);
  const worldVisualDna = buildWorldVisualDna(baseSb.world_setting, rawIdea, mood);
  const voiceProfile = resolveVoiceAcousticProfile(voice);

  const baseAudio =
    baseSb.audio && typeof baseSb.audio === 'object'
      ? (baseSb.audio as Record<string, any>)
      : {};
  const rawSfxMusic = cleanProseFragment(baseAudio.sfx_and_music);
  const sfxMusic = noMusic
    ? stripMusicTerms(rawSfxMusic) || 'subtle natural foley (footsteps, wind, birds, cloth rustle)'
    : rawSfxMusic ||
      `lighthearted ${cleanProseFragment(mood).toLowerCase() || 'playful'} orchestral score and crisp cartoon foley`;

  type EpisodeActSpec = {
    actLabel: string;
    shotType: string;
    camera: string;
    continuityBridge: string;
    action: string;
    dialogue: string;
  };

  const buildSerializedActs = (): EpisodeActSpec[] => {
    const openingDialogue =
      cleanProseFragment(baseAudio.dialogue) || 'Wah, petualangan seru kita dimulai hari ini!';

    const opening: EpisodeActSpec = {
      actLabel: 'Pembuka & Hook',
      shotType: 'Wide / Establishing Shot',
      camera: 'Wide establishing shot with a slow smooth dolly-in',
      continuityBridge: '',
      action: `${characterVisualDna} steps cheerfully into the scene, notices the exciting discovery from "${cleanProseFragment(rawIdea)}", and gestures forward with bright curiosity and expressive anticipation.`,
      dialogue: trimDialogueForDuration(openingDialogue, duration)
    };

    const middleAdventure: EpisodeActSpec = {
      actLabel: 'Petualangan & Konflik',
      shotType: 'Dynamic Medium / Tracking Shot',
      camera: 'Dynamic eye-level medium tracking shot',
      continuityBridge:
        'Continuing seamlessly from the previous moment under the exact same lighting and environment,',
      action: `${characterVisualDna} darts forward through the same setting, reacts with determined surprise to a playful obstacle from "${cleanProseFragment(rawIdea)}", and leaps into energetic motion.`,
      dialogue: trimDialogueForDuration('Ayo kita lewati tantangan ini bersama!', duration)
    };

    const middleClimax: EpisodeActSpec = {
      actLabel: 'Klimaks Aksi',
      shotType: 'Dynamic Medium / Tracking Shot',
      camera: 'Dynamic eye-level medium tracking shot',
      continuityBridge:
        'Following directly from the action of the previous shot without resetting the scene,',
      action: `${characterVisualDna} spots a clever clue, beams with confidence, and performs the decisive playful move that turns the tide in "${cleanProseFragment(rawIdea)}".`,
      dialogue: trimDialogueForDuration('Aha! Aku tahu cara menyelesaikannya!', duration)
    };

    const finale: EpisodeActSpec = {
      actLabel: 'Klimaks & Penutup',
      shotType: 'Hero / Closing Shot',
      camera: 'Warm medium close-up hero shot with gentle pull-back',
      continuityBridge:
        'Continuing smoothly from the resolved moment in the exact same setting,',
      action: `${characterVisualDna} celebrates the joyful success with a warm triumphant smile, shares a proud happy pose, and waves cheerfully as the episode concludes.`,
      dialogue: trimDialogueForDuration(
        'Hore, berhasil! Sampai jumpa di petualangan berikutnya!',
        duration
      )
    };

    if (sceneCount === 2) return [opening, finale];
    if (sceneCount === 4) return [opening, middleAdventure, middleClimax, finale];
    return [opening, middleAdventure, finale];
  };

  const acts = buildSerializedActs();
  const scenes = acts.map((act, idx) => {
    const sceneNumber = idx + 1;
    const compiledVeoPrompt = buildCinematicVeoPrompt({
      mode: 'episode',
      duration,
      aspectRatio,
      style,
      voice,
      mood,
      facelessCharacter,
      noMusic,
      characterVisualLock: characterVisualDna,
      worldVisualLock: worldVisualDna,
      cameraFraming: act.camera,
      continuityBridge: act.continuityBridge,
      actionDescription: act.action,
      dialogue: act.dialogue,
      sfxAndMusic: sfxMusic
    });

    return {
      sceneNumber,
      actLabel: act.actLabel,
      shotType: act.shotType,
      recommendedModel,
      storyboard: {
        safety_passed: true,
        production_mode: 'episode',
        faceless_character: facelessCharacter,
        no_music: noMusic,
        title: `${episodeTitle} — ${act.actLabel}`,
        visual_style: visualStyle,
        camera: `${act.shotType} — ${act.camera}`,
        action: act.continuityBridge ? `${act.continuityBridge} ${act.action}` : act.action,
        world_setting: worldVisualDna,
        audio: {
          voice_type: voice,
          dialogue: act.dialogue,
          sfx_and_music: sfxMusic
        },
        compiled_veo_prompt: compiledVeoPrompt,
        character_bible: runningBible
      }
    };
  });

  return res.json({
    title: episodeTitle,
    safety_passed: true,
    episodeSeed,
    facelessCharacter,
    noMusic,
    characterVisualDna,
    worldVisualDna,
    voiceAcousticSignature: voiceProfile.signature,
    voiceSpeechMode: voiceProfile.speechMode,
    character_bible: runningBible,
    world_setting: worldVisualDna,
    recommendedModel,
    production_mode: 'episode',
    scenes
  });
});

app.post('/api/studio/jobs', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const body = req.body && typeof req.body === 'object' ? { ...req.body } : {};
  const rawModel = typeof body.model === 'string' && body.model.trim()
    ? body.model.trim()
    : 'veo-3.1-lite-8s-landscape';
  const normalizedModel = rawModel
    .replace(/veo-3\.1-fast/g, 'veo-3.1-lite')
    .replace(/-[46]s-/g, '-8s-');

  const upstreamPayload: Record<string, unknown> = {
    ...body,
    model: normalizedModel
  };

  if (typeof body.prompt === 'string' && body.prompt.trim()) {
    upstreamPayload.prompt = enforceMaxPromptLength(body.prompt.trim(), 1780);
  }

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

  await forwardJsonProxy(res, `${KEEPS_API_URL}/api/v1/jobs`, {
    method: 'POST',
    headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(upstreamPayload)
  });
});

app.get('/api/studio/jobs/:id', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const id = encodeURIComponent(String(req.params.id));
  await forwardJsonProxy(res, `${KEEPS_API_URL}/api/v1/jobs/${id}`, {
    method: 'GET',
    headers: buildKeepsHeaders()
  });
});

app.delete('/api/studio/jobs/:id', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const id = encodeURIComponent(String(req.params.id));
  await forwardJsonProxy(res, `${KEEPS_API_URL}/api/v1/jobs/${id}`, {
    method: 'DELETE',
    headers: buildKeepsHeaders()
  });
});

app.post('/api/studio/videos/merge', requireQizaSession, async (req: Request, res: Response) => {
  if (!ensureKeepsConfigured(res)) return;
  const fileNames = Array.isArray(req.body?.fileNames) ? req.body.fileNames : [];
  if (fileNames.length < 2) {
    return res.status(400).json({
      error: 'Pilih minimal 2 video adegan untuk digabungkan menjadi 1 film.'
    });
  }
  await forwardJsonProxy(res, `${KEEPS_API_URL}/api/v1/videos/merge`, {
    method: 'POST',
    headers: buildKeepsHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ fileNames })
  });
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Server] Keeps & Kids AI Animation Studio (animasi.qiza.my.id) berjalan di port ${PORT}`
    );
  });
}

startServer();
