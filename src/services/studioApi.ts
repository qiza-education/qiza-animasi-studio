/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - SECURE FRONTEND API CLIENT
 * File: src/services/studioApi.ts
 *
 * Seluruh panggilan menuju server Express lokal (/api/sso/*, /api/studio/*, /api/projects/*).
 * Tidak pernah menyimpan atau mengirim KEEPS_API_KEY di browser.
 */

import {
  AdminBotErrorItem,
  AdminVideoItem,
  AnimationProject,
  EnhanceEpisodePayload,
  EnhanceEpisodeResponse,
  EnhancePromptPayload,
  EnhancePromptResponse,
  EpisodeStoryboardScene,
  PersistedStudioJob,
  ProjectSceneRecord,
  SsoStatusResponse,
  Storyboard,
  StoryDna,
  StudioJob,
  StudioJobStatus
} from '../types';

const SESSION_STORAGE_KEY = 'qiza_animasi_session_token';

export class SessionExpiredError extends Error {
  code: string;
  constructor(message: string, code = 'SSO_TOKEN_EXPIRED') {
    super(message);
    this.name = 'SessionExpiredError';
    this.code = code;
  }
}

export class ApiRequestError extends Error {
  code?: string;
  refId?: string;
  refunded?: boolean;
  status: number;
  constructor(
    message: string,
    opts: { status: number; code?: string; refId?: string; refunded?: boolean }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = opts.status;
    this.code = opts.code;
    this.refId = opts.refId;
    this.refunded = opts.refunded;
  }
}

export function toSafeString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.message === 'string') return obj.message;
    if (typeof obj.error === 'string') return obj.error;
    if (typeof obj.detail === 'string') return obj.detail;
    if (typeof obj.reason === 'string') return obj.reason;
    try {
      return JSON.stringify(value);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function normalizeJobStatus(rawStatus: unknown): StudioJobStatus {
  const s = toSafeString(rawStatus, 'queued').toLowerCase().trim();
  if (
    s === 'queued' ||
    s === 'processing' ||
    s === 'completed' ||
    s === 'failed' ||
    s === 'cancelled' ||
    s === 'canceled'
  ) {
    return s;
  }
  if (s === 'pending' || s === 'waiting') return 'queued';
  if (s === 'running' || s === 'in_progress') return 'processing';
  if (s === 'done' || s === 'succeeded' || s === 'success') return 'completed';
  if (s === 'error') return 'failed';
  return 'queued';
}

export function normalizeStudioJob(raw: unknown): StudioJob {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const candidate = (
    root.job && typeof root.job === 'object'
      ? root.job
      : root.data && typeof root.data === 'object' && root.data.job
      ? root.data.job
      : root.data && typeof root.data === 'object' && root.data.id
      ? root.data
      : root
  ) as Record<string, any>;

  const id = toSafeString(candidate.id ?? candidate.jobId ?? candidate._id).trim();
  if (!id) {
    throw new Error('Server studio tidak mengembalikan ID antrean video yang valid.');
  }

  const rawProgress = candidate.progress;
  const progress =
    typeof rawProgress === 'number'
      ? rawProgress
      : rawProgress && typeof rawProgress === 'object' && typeof rawProgress.percent === 'number'
      ? rawProgress.percent
      : undefined;

  const rawResult =
    candidate.result && typeof candidate.result === 'object'
      ? (candidate.result as Record<string, any>)
      : undefined;
  const videoPath = toSafeString(
    rawResult?.videoPath ??
      rawResult?.video_path ??
      rawResult?.url ??
      candidate.videoPath ??
      candidate.video_path
  ).trim();

  const errorText = candidate.error ? scrubUserFacingError(candidate.error) : undefined;

  return {
    ...candidate,
    id,
    status: normalizeJobStatus(candidate.status),
    progress,
    error: errorText,
    refId: candidate.refId ? toSafeString(candidate.refId) : undefined,
    refunded: typeof candidate.refunded === 'boolean' ? candidate.refunded : undefined,
    balanceAfter:
      typeof root.balanceAfter === 'number'
        ? root.balanceAfter
        : typeof candidate.balanceAfter === 'number'
        ? candidate.balanceAfter
        : undefined,
    result: videoPath
      ? { ...(rawResult || {}), videoPath }
      : rawResult
      ? { ...rawResult, videoPath: '' }
      : undefined
  };
}

function normalizeStoryDna(raw: unknown): StoryDna | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const d = raw as Record<string, any>;
  return {
    audience_tone: d.audience_tone || 'all_ages_clean',
    genre_mood: d.genre_mood || 'komedi_absurd',
    story_arc: d.story_arc || 'in_medias_res',
    audio_mode: d.audio_mode || 'dialog_karakter',
    music_direction: d.music_direction || 'none_ambient'
  };
}

function normalizeStoryboard(raw: unknown): Storyboard {
  const sb = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const rawAudio =
    sb.audio && typeof sb.audio === 'object' ? (sb.audio as Record<string, any>) : undefined;
  const compiledPrompt = toSafeString(sb.video_prompt ?? sb.compiled_veo_prompt);

  return {
    safety_passed: sb.safety_passed !== false,
    safety_reason: sb.safety_reason ? toSafeString(sb.safety_reason) : undefined,
    production_mode: sb.production_mode === 'episode' ? 'episode' : 'single',
    faceless_character: Boolean(sb.faceless_character),
    no_music: Boolean(sb.no_music),
    story_dna: normalizeStoryDna(sb.story_dna),
    scene_number: typeof sb.scene_number === 'number' ? sb.scene_number : undefined,
    pacing: sb.pacing ? toSafeString(sb.pacing) : undefined,
    camera_shot: sb.camera_shot ? toSafeString(sb.camera_shot) : undefined,
    action_beat: sb.action_beat ? toSafeString(sb.action_beat) : undefined,
    emotion_shift: sb.emotion_shift ? toSafeString(sb.emotion_shift) : undefined,
    dialogue_or_vo: sb.dialogue_or_vo !== undefined ? toSafeString(sb.dialogue_or_vo) : undefined,
    sfx_ambience: sb.sfx_ambience ? toSafeString(sb.sfx_ambience) : undefined,
    music_cue: sb.music_cue ? toSafeString(sb.music_cue) : undefined,
    video_prompt: compiledPrompt || undefined,
    title: sb.title ? toSafeString(sb.title) : undefined,
    visual_style: sb.visual_style ? toSafeString(sb.visual_style) : undefined,
    camera: sb.camera ? toSafeString(sb.camera) : undefined,
    action: sb.action ? toSafeString(sb.action) : undefined,
    world_setting: sb.world_setting ? toSafeString(sb.world_setting) : undefined,
    audio: rawAudio
      ? {
          voice_type: rawAudio.voice_type ? toSafeString(rawAudio.voice_type) : undefined,
          dialogue: rawAudio.dialogue ? toSafeString(rawAudio.dialogue) : undefined,
          sfx_and_music: rawAudio.sfx_and_music
            ? toSafeString(rawAudio.sfx_and_music)
            : undefined
        }
      : undefined,
    compiled_veo_prompt: compiledPrompt || undefined,
    character_bible: sb.character_bible ?? null
  };
}

export function getStoredSessionToken(): string {
  return sessionStorage.getItem(SESSION_STORAGE_KEY) || '';
}

export function setStoredSessionToken(token?: string): void {
  if (token) {
    sessionStorage.setItem(SESSION_STORAGE_KEY, token);
  }
}

export function clearStoredSessionToken(): void {
  sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

function buildHeaders(extra?: Record<string, string>): HeadersInit {
  const token = getStoredSessionToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {})
  };
}

export function scrubUserFacingError(raw: unknown, fallback = 'Terjadi kendala saat memproses permintaan. Tunggu beberapa menit lalu coba lagi.'): string {
  const msg = toSafeString(raw, fallback).trim();
  if (!msg) return fallback;
  // Never show Chinese characters, internal provider names, raw URLs, or JSON blobs to users
  if (
    /[\u4e00-\u9fff]/.test(msg) ||
    /flow2api|keeps-api|https?:\/\/|localhost:\d+|^\s*[\[{]/i.test(msg)
  ) {
    return fallback;
  }
  return msg;
}

async function handleJsonResponse<T>(res: Response, fallbackMsg: string): Promise<T> {
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }

  if (res.status === 401) {
    clearStoredSessionToken();
    throw new SessionExpiredError(
      scrubUserFacingError(
        data?.error ?? data?.message,
        'Sesi kamu sudah berakhir. Silakan masuk lagi.'
      ),
      toSafeString(data?.code, 'SSO_TOKEN_EXPIRED')
    );
  }

  if (!res.ok) {
    const errMessage = scrubUserFacingError(
      data?.error ?? data?.message ?? data?.detail,
      fallbackMsg
    );
    if (res.status >= 500) {
      reportClientError({
        step: 'API Fetch',
        route: res.url || fallbackMsg,
        status: res.status,
        code: data?.code ? toSafeString(data.code) : 'HTTP_5XX',
        message: errMessage || fallbackMsg
      });
    }
    throw new ApiRequestError(errMessage || fallbackMsg, {
      status: res.status,
      code: data?.code ? toSafeString(data.code) : undefined,
      refId: data?.refId ? toSafeString(data.refId) : undefined,
      refunded: typeof data?.refunded === 'boolean' ? data.refunded : undefined
    });
  }

  return data as T;
}

// ==========================================
// 1. SSO AUTHENTICATION
// ==========================================
export async function validateSsoToken(token: string): Promise<SsoStatusResponse> {
  const res = await fetch('/api/sso/validate', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token })
  });
  const data = await handleJsonResponse<SsoStatusResponse>(
    res,
    'Gagal memverifikasi tiket masuk Kelas Qiza'
  );
  if (data.sessionToken) {
    setStoredSessionToken(data.sessionToken);
  }
  return data;
}

export async function fetchCurrentSsoSession(): Promise<SsoStatusResponse> {
  const res = await fetch('/api/sso/me', {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders()
  });
  const data = await handleJsonResponse<SsoStatusResponse>(
    res,
    'Sesi siswa belum aktif'
  );
  if (data.sessionToken) {
    setStoredSessionToken(data.sessionToken);
  }
  return data;
}

export async function logoutSsoSession(): Promise<void> {
  try {
    await fetch('/api/sso/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders()
    });
  } finally {
    clearStoredSessionToken();
  }
}

// ==========================================
// 2. STUDIO VIDEO AI PROXY (/api/studio/*)
// ==========================================
export async function enhanceStudioPrompt(
  payload: EnhancePromptPayload
): Promise<EnhancePromptResponse> {
  const res = await fetch('/api/studio/prompts/enhance', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      ...payload,
      duration: 8,
      mode: payload.mode || 'single',
      facelessCharacter: Boolean(payload.facelessCharacter),
      noMusic: Boolean(payload.noMusic),
      ...(payload.story_dna ? { story_dna: payload.story_dna } : {})
    })
  });
  const raw = await handleJsonResponse<Record<string, any>>(
    res,
    'Gagal menghubungi Sutradara AI'
  );
  const fallbackModel = `veo-3.1-lite-8s-${payload.aspectRatio}`;
  const rawModel = toSafeString(raw.recommendedModel).trim();
  const normalizedModel = rawModel
    ? rawModel.replace(/veo-3\.1-fast/g, 'veo-3.1-lite').replace(/-[46]s-/g, '-8s-')
    : fallbackModel;
  return {
    storyboard: normalizeStoryboard(raw.storyboard ?? raw),
    story_dna: normalizeStoryDna(raw.story_dna ?? raw.storyboard?.story_dna),
    recommendedModel: normalizedModel,
    meta: raw.meta && typeof raw.meta === 'object' ? raw.meta : undefined
  };
}

export async function enhanceEpisodeStoryboard(
  payload: EnhanceEpisodePayload
): Promise<EnhanceEpisodeResponse> {
  const res = await fetch('/api/studio/episodes/storyboard', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      ...payload,
      duration: 8,
      facelessCharacter: Boolean(payload.facelessCharacter),
      noMusic: Boolean(payload.noMusic),
      ...(payload.story_dna ? { story_dna: payload.story_dna } : {})
    })
  });
  const raw = await handleJsonResponse<Record<string, any>>(
    res,
    'Gagal menyusun naskah episode dengan Sutradara AI'
  );

  const fallbackModel = `veo-3.1-lite-8s-${payload.aspectRatio}`;
  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
  const normalizedScenes: EpisodeStoryboardScene[] = rawScenes.map((item: any, idx: number) => {
    const sn =
      typeof item?.scene_number === 'number' && item.scene_number > 0
        ? item.scene_number
        : typeof item?.sceneNumber === 'number' && item.sceneNumber > 0
        ? item.sceneNumber
        : idx + 1;
    const sb = normalizeStoryboard(item?.storyboard ?? item);
    return {
      sceneNumber: sn,
      scene_number: sn,
      actLabel: toSafeString(item?.actLabel, `Adegan ${idx + 1}`),
      shotType: item?.shotType ? toSafeString(item.shotType) : undefined,
      isContinuousFraming: Boolean(item?.isContinuousFraming),
      pacing: item?.pacing ? toSafeString(item.pacing) : sb.pacing,
      camera_shot: item?.camera_shot ? toSafeString(item.camera_shot) : sb.camera_shot,
      action_beat: item?.action_beat ? toSafeString(item.action_beat) : sb.action_beat,
      emotion_shift: item?.emotion_shift ? toSafeString(item.emotion_shift) : sb.emotion_shift,
      dialogue_or_vo:
        item?.dialogue_or_vo !== undefined
          ? toSafeString(item.dialogue_or_vo)
          : sb.dialogue_or_vo,
      sfx_ambience: item?.sfx_ambience ? toSafeString(item.sfx_ambience) : sb.sfx_ambience,
      music_cue: item?.music_cue ? toSafeString(item.music_cue) : sb.music_cue,
      video_prompt: item?.video_prompt
        ? toSafeString(item.video_prompt)
        : sb.video_prompt || sb.compiled_veo_prompt,
      storyboard: sb,
      recommendedModel:
        toSafeString(item?.recommendedModel).trim() ||
        toSafeString(raw.recommendedModel).trim() ||
        fallbackModel
    };
  });

  const parsedSeed = Number(raw.episodeSeed);
  const episodeSeed =
    Number.isInteger(parsedSeed) && parsedSeed > 0
      ? parsedSeed
      : Math.floor(100000 + Math.random() * 900000);

  return {
    title: toSafeString(raw.title, 'Cerita Animasi'),
    safety_passed: raw.safety_passed !== false,
    safety_reason: raw.safety_reason ? toSafeString(raw.safety_reason) : undefined,
    story_dna: normalizeStoryDna(raw.story_dna),
    episodeSeed,
    characterVisualDna: raw.characterVisualDna
      ? toSafeString(raw.characterVisualDna)
      : undefined,
    propContinuity: raw.propContinuity ? toSafeString(raw.propContinuity) : undefined,
    worldVisualDna: raw.worldVisualDna ? toSafeString(raw.worldVisualDna) : undefined,
    voiceAcousticSignature: raw.voiceAcousticSignature
      ? toSafeString(raw.voiceAcousticSignature)
      : undefined,
    voiceSpeechMode:
      raw.voiceSpeechMode === 'off_screen_narration' ||
      raw.voiceSpeechMode === 'instrumental' ||
      raw.voiceSpeechMode === 'on_screen_lip_sync'
        ? raw.voiceSpeechMode
        : undefined,
    facelessCharacter: raw.facelessCharacter ? Boolean(raw.facelessCharacter) : undefined,
    noMusic: raw.noMusic ? Boolean(raw.noMusic) : undefined,
    character_bible: raw.character_bible ?? null,
    world_setting: raw.world_setting ? toSafeString(raw.world_setting) : undefined,
    recommendedModel: toSafeString(raw.recommendedModel).trim() || fallbackModel,
    scenes: normalizedScenes
  };
}

export async function fetchCreditBalance(): Promise<{
  balance: number;
  isUnlimited?: boolean;
}> {
  const res = await fetch('/api/credits/balance', {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders()
  });
  return handleJsonResponse<{ balance: number; isUnlimited?: boolean }>(
    res,
    'Gagal memeriksa saldo kredit saat ini.'
  );
}

export interface CreateStudioJobOptions {
  seed?: number;
  sceneIndex?: number;
  anchorSceneVideoUrl?: string;
  previousSceneVideoUrl?: string;
  idempotencyKey?: string;
  projectId?: string;
  jobType?: 'single' | 'episode_scene' | 'merge';
  idea?: string;
  title?: string;
  style?: string;
  aspectRatio?: 'landscape' | 'portrait';
}

const PENDING_SUBMISSION_PREFIX = 'qiza_animasi_pending_submission_';
let activeStudioUserId = '';

export function setActiveStudioUserId(userId?: string | null): void {
  activeStudioUserId = String(userId || '').trim();
}

function getPendingSubmissionKey(userId?: string | null): string | null {
  const uid = String(userId || activeStudioUserId || '').trim();
  return uid ? `${PENDING_SUBMISSION_PREFIX}${uid}` : null;
}

export interface PendingSubmissionMarker {
  idempotencyKey: string;
  title: string;
  startedAt: number;
}

export function readPendingSubmissionMarker(userId?: string | null): PendingSubmissionMarker | null {
  const storageKey = getPendingSubmissionKey(userId);
  if (!storageKey) return null;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.startedAt !== 'number') return null;
    if (Date.now() - parsed.startedAt > 5 * 60 * 1000) {
      localStorage.removeItem(storageKey);
      return null;
    }
    return parsed as PendingSubmissionMarker;
  } catch {
    return null;
  }
}

export function clearPendingSubmissionMarker(userId?: string | null): void {
  const storageKey = getPendingSubmissionKey(userId);
  if (!storageKey) return;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // ignore
  }
}

export async function createStudioJob(
  prompt: string,
  model: string,
  options?: CreateStudioJobOptions
): Promise<{ job: StudioJob }> {
  const payload: Record<string, unknown> = { prompt, model };
  if (options?.seed && Number.isInteger(options.seed) && options.seed > 0) {
    payload.seed = options.seed;
  }
  if (typeof options?.sceneIndex === 'number' && options.sceneIndex >= 0) {
    payload.sceneIndex = options.sceneIndex;
  }
  if (options?.anchorSceneVideoUrl) {
    payload.anchorSceneVideoUrl = options.anchorSceneVideoUrl;
  }
  if (options?.previousSceneVideoUrl) {
    payload.previousSceneVideoUrl = options.previousSceneVideoUrl;
  }
  if (options?.projectId) {
    payload.projectId = options.projectId;
  }
  if (options?.jobType) {
    payload.jobType = options.jobType;
  }
  if (options?.idea) {
    payload.idea = options.idea;
  }
  if (options?.title) {
    payload.title = options.title;
  }
  if (options?.style) {
    payload.style = options.style;
  }
  if (options?.aspectRatio) {
    payload.aspectRatio = options.aspectRatio;
  }

  const idemKey =
    options?.idempotencyKey ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

  const pendingKey = getPendingSubmissionKey();
  if (pendingKey) {
    try {
      localStorage.setItem(
        pendingKey,
        JSON.stringify({
          idempotencyKey: idemKey,
          title: options?.title || 'Animasi Qiza',
          startedAt: Date.now()
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }

  try {
    const res = await fetch('/api/studio/jobs', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders({
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey
      }),
      body: JSON.stringify(payload)
    });
    const raw = await handleJsonResponse<unknown>(
      res,
      'Gagal memulai pembuatan video animasi'
    );
    return { job: normalizeStudioJob(raw) };
  } finally {
    clearPendingSubmissionMarker();
  }
}

export async function getStudioJobStatus(jobId: string): Promise<{ job: StudioJob }> {
  const res = await fetch(`/api/studio/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders()
  });
  const raw = await handleJsonResponse<unknown>(
    res,
    'Gagal memeriksa status antrean video'
  );
  return { job: normalizeStudioJob(raw) };
}

export async function cancelStudioJob(jobId: string): Promise<void> {
  const res = await fetch(`/api/studio/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: buildHeaders()
  });
  await handleJsonResponse<Record<string, unknown>>(
    res,
    'Gagal membatalkan antrean video'
  );
}

export function extractVideoFileName(videoPathOrName: string): string {
  const clean = videoPathOrName.split('?')[0].trim();
  const parts = clean.split('/').filter(Boolean);
  return parts[parts.length - 1] || clean;
}

export async function fetchProtectedStudioVideo(
  videoPathOrName: string,
  signal?: AbortSignal
): Promise<{ objectUrl: string; blob: Blob; fileName: string }> {
  const fileName = extractVideoFileName(videoPathOrName);
  const res = await fetch(`/api/studio/videos/${encodeURIComponent(fileName)}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders(),
    signal
  });

  if (res.status === 401) {
    clearStoredSessionToken();
    throw new SessionExpiredError(
      'Sesi belajarmu sudah berakhir saat memuat video. Silakan masuk ulang di Kelas Qiza.'
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let parsedMsg = '';
    try {
      const parsed = JSON.parse(errText);
      parsedMsg = scrubUserFacingError(parsed?.error ?? parsed?.message, '');
    } catch {
      parsedMsg = '';
    }
    throw new Error(parsedMsg || 'Gagal memuat video dari studio. Coba beberapa saat lagi.');
  }

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  return { objectUrl, blob, fileName };
}

export async function mergeStudioVideos(
  fileNames: string[]
): Promise<{ videoPath?: string; fileName?: string; job?: StudioJob }> {
  const res = await fetch('/api/studio/videos/merge', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ fileNames })
  });
  const raw = await handleJsonResponse<Record<string, any>>(
    res,
    'Gagal menggabungkan adegan video'
  );
  return {
    videoPath: raw.videoPath ? toSafeString(raw.videoPath) : undefined,
    fileName: raw.fileName ? toSafeString(raw.fileName) : undefined,
    job: raw.job ? normalizeStudioJob(raw.job) : undefined
  };
}

// ==========================================
// 3. GALERI PROYEK POSTGRESQL (/api/projects)
// ==========================================
export async function listProjects(): Promise<{
  projects: AnimationProject[];
  storageAvailable: boolean;
}> {
  const res = await fetch('/api/projects', {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders()
  });
  return handleJsonResponse<{ projects: AnimationProject[]; storageAvailable: boolean }>(
    res,
    'Gagal memuat daftar karyamu'
  );
}

export async function saveProject(payload: {
  id?: string;
  title: string;
  character_bible: string | null;
  scenes: ProjectSceneRecord[];
  credits_spent: number;
}): Promise<{ project: AnimationProject }> {
  const res = await fetch('/api/projects', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload)
  });
  return handleJsonResponse<{ project: AnimationProject }>(
    res,
    'Gagal menyimpan karya ke galeri'
  );
}

export async function deleteProject(projectId: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: buildHeaders()
  });
  await handleJsonResponse<{ ok: boolean }>(res, 'Gagal menghapus karya');
}

// ==========================================
// 4. CLIENT ERROR REPORTING, MY JOBS & ADMIN LIBRARY
// ==========================================
export function reportClientError(payload: {
  step?: string;
  route?: string;
  jobId?: string;
  style?: string;
  action?: string;
  status?: number;
  code?: string;
  message: string;
  stack?: string;
}): void {
  try {
    const cleanMsg = String(payload.message || 'Client error')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .slice(0, 600);
    const cleanStack = String(payload.stack || '').slice(0, 600);
    void fetch('/api/studio/client-errors', {
      method: 'POST',
      credentials: 'include',
      headers: buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        step: payload.step || 'UI',
        route: payload.route || 'frontend',
        jobId: payload.jobId,
        style: payload.style,
        action: payload.action,
        status: payload.status || 0,
        code: payload.code || 'CLIENT_UI_ERROR',
        message: cleanMsg,
        stack: cleanStack
      })
    }).catch(() => {});
  } catch {
    // Non-blocking
  }
}

export async function listMyStudioJobs(): Promise<{ jobs: PersistedStudioJob[] }> {
  const res = await fetch('/api/studio/jobs', {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders()
  });
  return handleJsonResponse<{ jobs: PersistedStudioJob[] }>(
    res,
    'Gagal memeriksa antrean video di server.'
  );
}

export async function fetchAdminVideos(
  filters?: { status?: string; search?: string; style?: string },
  adminKey?: string
): Promise<{ videos: AdminVideoItem[] }> {
  const params = new URLSearchParams();
  if (filters?.status) params.set('status', filters.status);
  if (filters?.search) params.set('search', filters.search);
  if (filters?.style) params.set('style', filters.style);
  const qs = params.toString();
  const extraHeaders: Record<string, string> = {};
  if (adminKey?.trim()) {
    extraHeaders['x-admin-key'] = adminKey.trim();
  }
  const res = await fetch(`/api/admin/videos${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders(extraHeaders)
  });
  return handleJsonResponse<{ videos: AdminVideoItem[] }>(
    res,
    'Gagal memuat Library Video Admin.'
  );
}

export function getAdminVideoDownloadUrl(id: string): string {
  return `/api/admin/videos/${encodeURIComponent(id)}/download`;
}

export async function fetchAdminBotErrors(
  limit = 15,
  adminKey?: string
): Promise<{ errors: AdminBotErrorItem[] }> {
  const extraHeaders: Record<string, string> = {};
  if (adminKey?.trim()) {
    extraHeaders['x-admin-key'] = adminKey.trim();
  }
  const res = await fetch(`/api/admin/bot/errors?limit=${encodeURIComponent(String(limit))}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildHeaders(extraHeaders)
  });
  return handleJsonResponse<{ errors: AdminBotErrorItem[] }>(
    res,
    'Gagal memuat log error admin.'
  );
}

export async function testAdminTelegramAlert(
  adminKey?: string
): Promise<{ ok: boolean; telegramConfigured: boolean; sent: boolean; refId?: string }> {
  const extraHeaders: Record<string, string> = {};
  if (adminKey?.trim()) {
    extraHeaders['x-admin-key'] = adminKey.trim();
  }
  const res = await fetch('/api/admin/bot/test-telegram', {
    method: 'POST',
    credentials: 'include',
    headers: buildHeaders(extraHeaders),
    body: JSON.stringify({})
  });
  return handleJsonResponse<{ ok: boolean; telegramConfigured: boolean; sent: boolean; refId?: string }>(
    res,
    'Gagal mengirim tes alert Telegram.'
  );
}
