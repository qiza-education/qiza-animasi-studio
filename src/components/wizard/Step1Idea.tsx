/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STEP 1: IDE CERITA & KONTINUITAS
 * File: src/components/wizard/Step1Idea.tsx
 */

import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Eye,
  Lightbulb,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserCheck
} from 'lucide-react';
import {
  AudienceTone,
  AudioMode,
  CharacterBible,
  GenreMood,
  MusicDirection,
  StoryArc,
  StoryDna
} from '../../types';
import {
  AUDIENCE_TONE_LABELS,
  AUDIO_MODE_LABELS,
  GENRE_MOOD_LABELS,
  MUSIC_DIRECTION_LABELS,
  STORY_ARC_LABELS
} from '../../utils/storyDna';

interface Step1IdeaProps {
  idea: string;
  storyDna: StoryDna;
  sceneNumber: number;
  previousCharacterBible: CharacterBible;
  onChangeIdea: (value: string) => void;
  onChangeStoryDna: (next: StoryDna) => void;
  onResetCharacter: () => void;
  onNext: () => void;
}

const QUICK_IDEA_CHIPS = [
  {
    label: 'Kurir Salah Alamat',
    idea: 'Kurir paket mengantar kotak misterius yang terus bergetar ke lantai paling atas, lalu baru sadar ia salah gedung.',
    icon: Clock
  },
  {
    label: 'Koki Telur Dadar',
    idea: 'Seorang koki perfeksionis mencoba membalik telur dadar di wajan super licin sambil diawasi juri yang wajahnya datar.',
    icon: Coffee
  },
  {
    label: 'Misteri Lampu Lorong',
    idea: 'Penjaga perpustakaan malam mengikuti jejak kertas catatan yang berterbangan menuju ruang arsip yang lampunya berkedip.',
    icon: Eye
  },
  {
    label: 'Dokumenter Kucing',
    idea: 'Seekor kucing oranye mengamati mangkuk makanannya yang setengah kosong seolah sedang bertahan hidup di film dokumenter alam.',
    icon: Sparkles
  }
];

const GENRE_CARDS: { value: GenreMood; title: string; desc: string }[] = [
  {
    value: 'auto_vary',
    title: 'Acak Otomatis',
    desc: 'Berganti genre & ritme tiap kali buat video'
  },
  {
    value: 'komedi_absurd',
    title: 'Komedi Absurd',
    desc: 'Situasi kocak & reaksi tak terduga'
  },
  {
    value: 'slice_of_life_cozy',
    title: 'Slice of Life',
    desc: 'Momen tenang, hangat, dan realistis'
  },
  {
    value: 'misteri_ringan',
    title: 'Misteri Ringan',
    desc: 'Penasaran, petunjuk kecil, & ketegangan halus'
  },
  {
    value: 'action_cepat',
    title: 'Aksi Cepat',
    desc: 'Tempo sigap & gerakan dinamis'
  },
  {
    value: 'dokumenter_parodi',
    title: 'Dokumenter Parodi',
    desc: 'Narasi serius untuk kejadian sepele'
  },
  {
    value: 'plot_twist',
    title: 'Plot Twist',
    desc: 'Bangunan situasi yang berbalik di akhir'
  },
  {
    value: 'drama_singkat',
    title: 'Drama Singkat',
    desc: 'Emosi manusiawi yang padat & berkesan'
  }
];

export function formatBibleSummary(bible: CharacterBible): string {
  if (!bible) return '';
  if (typeof bible === 'string') return bible;
  try {
    return Object.entries(bible)
      .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(' · ');
  } catch {
    return String(bible);
  }
}

export const Step1Idea: React.FC<Step1IdeaProps> = ({
  idea,
  storyDna,
  sceneNumber,
  previousCharacterBible,
  onChangeIdea,
  onChangeStoryDna,
  onResetCharacter,
  onNext
}) => {
  const [showAdvancedDna, setShowAdvancedDna] = useState(false);
  const canProceed = idea.trim().length >= 5;

  const handleRandomIdea = () => {
    const others = QUICK_IDEA_CHIPS.filter((c) => c.idea !== idea.trim());
    const pool = others.length > 0 ? others : QUICK_IDEA_CHIPS;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    onChangeIdea(picked.idea);
  };

  return (
    <div className="space-y-4 sm:space-y-6 animate-in fade-in duration-200">
      {/* Banner Kontinuitas Karakter saat Lanjutkan Adegan */}
      {previousCharacterBible && (
        <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl sm:rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-emerald-950">
                Melanjutkan Adegan #{sceneNumber} — Karakter Konsisten
              </h3>
              <p className="text-xs text-emerald-800 leading-relaxed line-clamp-2">
                {formatBibleSummary(previousCharacterBible)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetCharacter}
            className="self-start sm:self-center min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Buat Karakter Baru</span>
          </button>
        </div>
      )}

      {/* Main Story Input Card */}
      <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-slate-200/80 shadow-sm space-y-5">
        <div className="space-y-1">
          <span className="text-xs font-extrabold uppercase tracking-wider text-amber-600 flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4" />
            <span>Langkah 1 · Adegan #{sceneNumber}</span>
          </span>
          <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900">
            Apa Cerita Animasi yang Ingin Kamu Buat?
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 font-medium">
            Tulis bayangan ceritamu dalam satu atau dua kalimat sederhana, atau pilih inspirasi cepat di bawah.
          </p>
        </div>

        {/* Textarea Cerita */}
        <div className="space-y-1.5">
          <label
            htmlFor="story-idea-textarea"
            className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block"
          >
            Ide Ceritamu
          </label>
          <textarea
            id="story-idea-textarea"
            rows={3}
            value={idea}
            onChange={(e) => onChangeIdea(e.target.value)}
            placeholder={
              previousCharacterBible
                ? 'Contoh: Karakter yang sama membuka pintu ruang arsip dan menemukan catatan aneh di atas meja...'
                : 'Contoh: Seorang kurir mengantar paket yang terus bergetar ke lantai atas, lalu baru sadar ia salah gedung...'
            }
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border-2 border-slate-200 focus:border-amber-400 focus:bg-white text-slate-900 font-semibold text-sm sm:text-base outline-none transition-all resize-none leading-relaxed"
          />
        </div>

        {/* Inspirasi Cepat (Wrapped Compact Pills + Acak Ide) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Inspirasi Cepat
            </span>
            <button
              type="button"
              onClick={handleRandomIdea}
              className="py-1.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Shuffle className="w-3.5 h-3.5 text-amber-600" />
              <span>Acak Ide</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_IDEA_CHIPS.map((chip) => {
              const Icon = chip.icon;
              const isSelected = idea.trim() === chip.idea;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => onChangeIdea(chip.idea)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-amber-500 bg-amber-50 text-amber-950 shadow-2xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isSelected ? 'text-amber-600' : 'text-slate-500'
                    }`}
                  />
                  <span>{chip.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Story DNA: Genre & Pengaturan Lanjutan */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Arah Cerita &amp; Genre (Story DNA)
            </span>
            <button
              type="button"
              onClick={() => setShowAdvancedDna((v) => !v)}
              className="py-1.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
              <span>Detail Alur &amp; Audio</span>
              {showAdvancedDna ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {GENRE_CARDS.map((opt) => {
              const selected = storyDna.genre_mood === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChangeStoryDna({ ...storyDna, genre_mood: opt.value })
                  }
                  className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950 shadow-xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-extrabold">{opt.title}</div>
                  <div className="text-[11px] opacity-75 mt-0.5 line-clamp-2">{opt.desc}</div>
                </button>
              );
            })}
          </div>

          {showAdvancedDna && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-extrabold text-slate-600 block">Target Penonton</span>
                <select
                  value={storyDna.audience_tone}
                  onChange={(e) =>
                    onChangeStoryDna({
                      ...storyDna,
                      audience_tone: e.target.value as AudienceTone
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-800 outline-none"
                >
                  {(Object.keys(AUDIENCE_TONE_LABELS) as AudienceTone[]).map((k) => (
                    <option key={k} value={k}>
                      {AUDIENCE_TONE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-extrabold text-slate-600 block">Struktur Alur (Story Arc)</span>
                <select
                  value={storyDna.story_arc}
                  onChange={(e) =>
                    onChangeStoryDna({
                      ...storyDna,
                      story_arc: e.target.value as StoryArc
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-800 outline-none"
                >
                  {(Object.keys(STORY_ARC_LABELS) as StoryArc[]).map((k) => (
                    <option key={k} value={k}>
                      {STORY_ARC_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-extrabold text-slate-600 block">Gaya Penyampaian Audio</span>
                <select
                  value={storyDna.audio_mode}
                  onChange={(e) =>
                    onChangeStoryDna({
                      ...storyDna,
                      audio_mode: e.target.value as AudioMode
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-800 outline-none"
                >
                  {(Object.keys(AUDIO_MODE_LABELS) as AudioMode[]).map((k) => (
                    <option key={k} value={k}>
                      {AUDIO_MODE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="font-extrabold text-slate-600 block">Arah Musik</span>
                <select
                  value={storyDna.music_direction}
                  onChange={(e) =>
                    onChangeStoryDna({
                      ...storyDna,
                      music_direction: e.target.value as MusicDirection
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-800 outline-none"
                >
                  {(Object.keys(MUSIC_DIRECTION_LABELS) as MusicDirection[]).map((k) => (
                    <option key={k} value={k}>
                      {MUSIC_DIRECTION_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>

        {/* Natural Flow Action Bar (Selalu tampil di mobile & desktop) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <span className="text-xs font-semibold text-slate-500">
            {canProceed
              ? 'Ide ceritamu sudah siap. Ayo pilih gaya visual!'
              : 'Tulis minimal 5 huruf ide cerita atau klik Inspirasi Cepat untuk lanjut.'}
          </span>
          <button
            type="button"
            disabled={!canProceed}
            onClick={onNext}
            className="min-h-[44px] py-3 px-6 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
          >
            <span>Lanjut ke Gaya Visual</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
