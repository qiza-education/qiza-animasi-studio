/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STORY DNA ROTATION & LABELS
 * File: src/utils/storyDna.ts
 */

import {
  AudienceTone,
  AudioMode,
  GenreMood,
  MusicDirection,
  StoryArc,
  StoryDna
} from '../types';

export const DEFAULT_STORY_DNA: StoryDna = {
  audience_tone: 'all_ages_clean',
  genre_mood: 'auto_vary',
  story_arc: 'auto_vary',
  audio_mode: 'auto_vary',
  music_direction: 'auto_vary'
};

export const CONCRETE_GENRE_MOODS: Exclude<GenreMood, 'auto_vary'>[] = [
  'komedi_absurd',
  'slice_of_life_cozy',
  'misteri_ringan',
  'action_cepat',
  'dokumenter_parodi',
  'plot_twist',
  'drama_singkat'
];

export const CONCRETE_STORY_ARCS: Exclude<StoryArc, 'auto_vary'>[] = [
  'in_medias_res',
  'fail_to_twist',
  'pov_monolog',
  'silent_visual',
  'twist_ending'
];

export const CONCRETE_AUDIO_MODES: Exclude<AudioMode, 'auto_vary'>[] = [
  'dialog_karakter',
  'narator_datar',
  'narator_dramatis',
  'silent_foley'
];

export const CONCRETE_MUSIC_DIRECTIONS: Exclude<MusicDirection, 'auto_vary'>[] = [
  'none_ambient',
  'minimal_tension',
  'dry_comedy_hits',
  'cozy_acoustic',
  'dynamic_switch'
];

export const AUDIENCE_TONE_LABELS: Record<AudienceTone, string> = {
  all_ages_clean: 'Semua Umur (Cerdas & Natural)',
  kids_workshop: 'Ramah Anak',
  teen_general: 'Remaja & Umum'
};

export const GENRE_MOOD_LABELS: Record<GenreMood, string> = {
  auto_vary: 'Acak Otomatis (Anti-Monoton)',
  komedi_absurd: 'Komedi Absurd',
  slice_of_life_cozy: 'Slice of Life Tenang',
  misteri_ringan: 'Misteri Ringan',
  action_cepat: 'Aksi Cepat',
  dokumenter_parodi: 'Dokumenter Parodi',
  plot_twist: 'Plot Twist',
  drama_singkat: 'Drama Singkat'
};

export const STORY_ARC_LABELS: Record<StoryArc, string> = {
  auto_vary: 'Acak Otomatis',
  in_medias_res: 'Langsung Konflik (Detik ke-1)',
  fail_to_twist: 'Gagal Lucu -> Solusi Tak Terduga',
  pov_monolog: 'Monolog / POV Karakter',
  silent_visual: 'Visual Hening (Tanpa Dialog)',
  twist_ending: 'Twist di Akhir'
};

export const AUDIO_MODE_LABELS: Record<AudioMode, string> = {
  auto_vary: 'Acak Otomatis',
  dialog_karakter: 'Dialog Karakter',
  narator_datar: 'Narator Datar (Deadpan)',
  narator_dramatis: 'Narator Dramatis',
  silent_foley: 'Hening + Efek Suara Nyata'
};

export const MUSIC_DIRECTION_LABELS: Record<MusicDirection, string> = {
  auto_vary: 'Acak Otomatis',
  none_ambient: 'Tanpa Musik (Suara Alam/Foley)',
  minimal_tension: 'Ketegangan Minimal',
  dry_comedy_hits: 'Aksen Komedi Kering',
  cozy_acoustic: 'Akustik Hangat',
  dynamic_switch: 'Dinamis Mengikuti Momen'
};

const RECENT_DNA_STORAGE_KEY = 'qiza_animasi_recent_story_dna';

export function loadRecentStoryDnaHistory(): StoryDna[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_DNA_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
}

export function saveResolvedStoryDnaToHistory(resolved: StoryDna): StoryDna[] {
  const prev = loadRecentStoryDnaHistory();
  const next = [resolved, ...prev].slice(0, 3);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_DNA_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota/privacy mode errors
  }
  return next;
}

function pickExcluding<T extends string>(pool: readonly T[], excluded: Set<string>): T {
  const candidates = pool.filter((item) => !excluded.has(item));
  const finalPool = candidates.length > 0 ? candidates : pool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}

export function resolveStoryDnaForGeneration(
  input: StoryDna,
  recentHistory: StoryDna[],
  noMusic = false
): StoryDna {
  const recentGenres = new Set(recentHistory.slice(0, 2).map((h) => h.genre_mood));
  const recentArcs = new Set(recentHistory.slice(0, 2).map((h) => h.story_arc));
  const recentAudio = new Set(recentHistory.slice(0, 2).map((h) => h.audio_mode));
  const recentMusic = new Set(recentHistory.slice(0, 2).map((h) => h.music_direction));

  const genre_mood =
    input.genre_mood === 'auto_vary'
      ? pickExcluding(CONCRETE_GENRE_MOODS, recentGenres)
      : input.genre_mood;

  const story_arc =
    input.story_arc === 'auto_vary'
      ? pickExcluding(CONCRETE_STORY_ARCS, recentArcs)
      : input.story_arc;

  let audio_mode =
    input.audio_mode === 'auto_vary'
      ? pickExcluding(CONCRETE_AUDIO_MODES, recentAudio)
      : input.audio_mode;

  if (story_arc === 'silent_visual' && input.audio_mode === 'auto_vary') {
    audio_mode = 'silent_foley';
  }

  let music_direction: Exclude<MusicDirection, 'auto_vary'>;
  if (noMusic) {
    music_direction = 'none_ambient';
  } else if (input.music_direction === 'auto_vary') {
    music_direction = pickExcluding(CONCRETE_MUSIC_DIRECTIONS, recentMusic);
  } else {
    music_direction = input.music_direction;
  }

  return {
    audience_tone: input.audience_tone || 'all_ages_clean',
    genre_mood,
    story_arc,
    audio_mode,
    music_direction
  };
}
