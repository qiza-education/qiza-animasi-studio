/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STEP 1: IDE CERITA & KONTINUITAS
 * File: src/components/wizard/Step1Idea.tsx
 */

import React from 'react';
import {
  ArrowRight,
  Compass,
  Flame,
  Lightbulb,
  Rocket,
  Shuffle,
  Sparkles,
  Trash2,
  UserCheck
} from 'lucide-react';
import { CharacterBible } from '../../types';

interface Step1IdeaProps {
  idea: string;
  mood: string;
  sceneNumber: number;
  previousCharacterBible: CharacterBible;
  onChangeIdea: (value: string) => void;
  onChangeMood: (value: string) => void;
  onResetCharacter: () => void;
  onNext: () => void;
}

const QUICK_IDEA_CHIPS = [
  {
    label: 'Kucing Astronot',
    idea: 'Kucing oranye gendut memakai helm astronot terbang memakai roket kardus menuju bulan yang terbuat dari keju kuning.',
    icon: Rocket
  },
  {
    label: 'Robot Es Krim',
    idea: 'Robot koki biru yang ceria menyusun menara es krim pelangi raksasa di taman bermain sekolah hingga membuat teman-temannya kagum.',
    icon: Sparkles
  },
  {
    label: 'Naga Cahaya Bintang',
    idea: 'Naga hijau mungil yang awalnya takut gelap lalu bersin mengeluarkan cahaya bintang warna-warni yang menerangi hutan.',
    icon: Flame
  },
  {
    label: 'Sepeda Bersayap',
    idea: 'Anak pemberani mengayuh sepeda bersayap melewati awan kapas manis dan pelangi cerah di langit pagi.',
    icon: Compass
  }
];

const MOOD_OPTIONS = [
  { value: 'Ceria & Lucu', desc: 'Penuh tawa dan energi positif' },
  { value: 'Petualangan Seru', desc: 'Menjelajah tempat baru yang hebat' },
  { value: 'Hangat & Ajaib', desc: 'Penuh keajaiban dongeng' },
  { value: 'Penuh Aksi', desc: 'Cepat, gesit, dan menegangkan' }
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
  mood,
  sceneNumber,
  previousCharacterBible,
  onChangeIdea,
  onChangeMood,
  onResetCharacter,
  onNext
}) => {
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
                ? 'Contoh: Sekarang karakter yang sama menemukan peta harta karun di balik air terjun pelangi...'
                : 'Contoh: Seekor kucing oranye memakai helm astronot terbang naik roket kardus menuju bulan keju...'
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

        {/* Mood Selector */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block">
            Suasana Cerita (Mood)
          </span>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {MOOD_OPTIONS.map((opt) => {
              const selected = mood === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeMood(opt.value)}
                  className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-amber-500 bg-amber-50 text-amber-950 shadow-xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-extrabold">{opt.value}</div>
                  <div className="text-[11px] opacity-75 mt-0.5 line-clamp-1">{opt.desc}</div>
                </button>
              );
            })}
          </div>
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
