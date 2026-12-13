/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STEP 4: FORMAT LAYAR (16:9 VS 9:16) & DURASI
 * File: src/components/wizard/Step4FormatDuration.tsx
 */

import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clapperboard,
  Clock,
  Coins,
  Film,
  Layers,
  Monitor,
  Smartphone
} from 'lucide-react';
import {
  formatCreditBadge,
  getEpisodeEstimatedCredits,
  getRenderVideoCreditCost
} from '../../config/credits';
import {
  EpisodeSceneCount,
  ProductionMode,
  VideoAspectRatio,
  VideoDuration
} from '../../types';

interface Step4FormatDurationProps {
  productionMode: ProductionMode;
  episodeSceneCount: EpisodeSceneCount;
  aspectRatio: VideoAspectRatio;
  duration: VideoDuration;
  onChangeProductionMode: (mode: ProductionMode) => void;
  onChangeEpisodeSceneCount: (count: EpisodeSceneCount) => void;
  onChangeAspectRatio: (ratio: VideoAspectRatio) => void;
  onChangeDuration: (dur: VideoDuration) => void;
  onBack: () => void;
  onNext: () => void;
}

const SCENE_COUNT_OPTIONS: {
  value: EpisodeSceneCount;
  title: string;
  desc: string;
}[] = [
  {
    value: 2,
    title: '2 Adegan',
    desc: 'Pembuka & Penutup'
  },
  {
    value: 3,
    title: '3 Adegan',
    desc: 'Pembuka, Petualangan, Penutup'
  },
  {
    value: 4,
    title: '4 Adegan',
    desc: 'Cerita Lengkap (4 Babak)'
  }
];

const DURATION_OPTIONS: {
  value: VideoDuration;
  shortTitle: string;
  desc: string;
}[] = [
  {
    value: 4,
    shortTitle: 'Adegan Kilat',
    desc: 'Pas untuk aksi lucu singkat.'
  },
  {
    value: 6,
    shortTitle: 'Pas & Seru',
    desc: 'Seimbang untuk dialog & aksi.'
  },
  {
    value: 8,
    shortTitle: 'Cerita Lengkap',
    desc: 'Lebih panjang dan sinematik.'
  }
];

export const Step4FormatDuration: React.FC<Step4FormatDurationProps> = ({
  productionMode,
  episodeSceneCount,
  aspectRatio,
  duration,
  onChangeProductionMode,
  onChangeEpisodeSceneCount,
  onChangeAspectRatio,
  onChangeDuration,
  onBack,
  onNext
}) => {
  const isEpisode = productionMode === 'episode';
  const totalEpisodeSeconds = episodeSceneCount * duration;
  const totalEpisodeCredits = getEpisodeEstimatedCredits(episodeSceneCount, duration);

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-slate-200/80 shadow-sm space-y-6 animate-in fade-in duration-200">
      <div className="space-y-1">
        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
          <Monitor className="w-4 h-4" />
          <span>Langkah 4 · Mode Cerita, Layar &amp; Durasi</span>
        </span>
        <h2 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900">
          Pilih Mode Produksi &amp; Ukuran Layar
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 font-medium">
          Buat satu klip singkat atau langsung susun 1 episode utuh yang otomatis digabung.
        </p>
      </div>

      {/* 1. Pemilih Mode Cerita */}
      <div className="space-y-2.5">
        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block">
          1. Mode Cerita
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onChangeProductionMode('single')}
            className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
              !isEpisode
                ? 'border-amber-500 bg-amber-50/70 ring-4 ring-amber-100 shadow-sm'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-1.5 font-display text-sm sm:text-base font-bold text-slate-900">
                <Film className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Klip Tunggal (1 Adegan)</span>
              </div>
              <p className="text-xs text-slate-600 leading-snug">
                Untuk video singkat 4, 6, atau 8 detik yang cepat dibuat.
              </p>
            </div>
            {!isEpisode && (
              <span className="w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onChangeProductionMode('episode')}
            className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer flex items-start justify-between gap-3 ${
              isEpisode
                ? 'border-indigo-500 bg-indigo-50/70 ring-4 ring-indigo-100 shadow-sm'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 font-display text-sm sm:text-base font-bold text-slate-900">
                <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>1 Episode Utuh</span>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                  Auto-Gabung
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-snug">
                Cerita otomatis dipecah menjadi beberapa adegan dan digabung menjadi 1 film .mp4.
              </p>
            </div>
            {isEpisode && (
              <span className="w-6 h-6 rounded-full bg-indigo-500 text-white flex items-center justify-center shrink-0">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Pengaturan Episode (hanya muncul jika mode = episode) */}
      {isEpisode && (
        <div className="p-4 sm:p-5 rounded-3xl bg-indigo-50/60 border-2 border-indigo-200 space-y-4">
          <div className="space-y-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
              <Clapperboard className="w-3.5 h-3.5 text-indigo-600" />
              <span>Jumlah Adegan Episode</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SCENE_COUNT_OPTIONS.map((opt) => {
                const selected = episodeSceneCount === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeEpisodeSceneCount(opt.value)}
                    className={`p-3 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-indigo-600 bg-white shadow-sm ring-2 ring-indigo-200'
                        : 'border-indigo-100 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-sm font-bold text-slate-900">
                        {opt.title}
                      </span>
                      {opt.value === 3 && (
                        <span className="text-[10px] font-extrabold text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-md">
                          Pas
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Kartu Info Ringkas Episode */}
          <div className="p-3.5 rounded-2xl bg-white border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-slate-800">
              <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>
                Total Durasi Episode:{' '}
                <strong className="text-indigo-700 tabular-nums">
                  {episodeSceneCount} adegan × {duration} detik = {totalEpisodeSeconds} detik
                </strong>
              </span>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-extrabold tabular-nums w-fit">
              <Coins className="w-3.5 h-3.5 text-amber-500" />
              <span>Estimasi: {formatCreditBadge(totalEpisodeCredits)}</span>
            </span>
          </div>
        </div>
      )}

      {/* Side-by-side Proportional Frame Visualizers (grid-cols-2 across mobile & desktop) */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block">
          2. Bentuk Layar
        </span>
        <div className="grid grid-cols-2 gap-3 sm:gap-5">
          {/* Horizontal 16:9 */}
          <button
            type="button"
            onClick={() => onChangeAspectRatio('landscape')}
            className={`rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 sm:gap-4 ${
              aspectRatio === 'landscape'
                ? 'border-sky-500 bg-sky-50/60 ring-4 ring-sky-100 shadow-md'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 font-display text-sm sm:text-base font-bold text-slate-900 min-w-0">
                <Monitor className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="truncate">Horizontal</span>
              </div>
              {aspectRatio === 'landscape' && (
                <span className="w-6 h-6 rounded-full bg-sky-500 text-white flex items-center justify-center shrink-0">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
              )}
            </div>

            <div className="flex items-center justify-center h-28 sm:h-36 bg-white rounded-2xl border border-slate-200 p-2">
              <div className="flex flex-col items-center w-full max-w-[160px]">
                <div className="w-full aspect-video rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 border-[3px] border-slate-800 shadow-sm flex items-center justify-center relative">
                  <span className="text-xs font-black text-white tracking-wider">
                    16:9
                  </span>
                </div>
                <div className="w-8 h-1.5 bg-slate-700 rounded-b-sm" />
                <div className="w-14 h-1 bg-slate-800 rounded-full" />
              </div>
            </div>

            <p className="text-[11px] sm:text-xs font-bold text-slate-600 leading-snug">
              Cocok untuk TV, Laptop &amp; YouTube
            </p>
          </button>

          {/* Vertical 9:16 */}
          <button
            type="button"
            onClick={() => onChangeAspectRatio('portrait')}
            className={`rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 sm:gap-4 ${
              aspectRatio === 'portrait'
                ? 'border-rose-500 bg-rose-50/60 ring-4 ring-rose-100 shadow-md'
                : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 font-display text-sm sm:text-base font-bold text-slate-900 min-w-0">
                <Smartphone className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="truncate">Vertikal</span>
              </div>
              {aspectRatio === 'portrait' && (
                <span className="w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center shrink-0">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
              )}
            </div>

            <div className="flex items-center justify-center h-28 sm:h-36 bg-white rounded-2xl border border-slate-200 p-2">
              <div className="h-full max-h-[108px] sm:max-h-[124px] aspect-[9/16] rounded-xl bg-gradient-to-b from-rose-400 to-amber-400 border-[3px] border-slate-800 shadow-sm flex flex-col items-center justify-between p-1.5">
                <div className="w-5 h-1 rounded-full bg-slate-900/70" />
                <span className="text-xs font-black text-white tracking-wider">
                  9:16
                </span>
                <div className="w-4 h-0.5 rounded-full bg-white/70" />
              </div>
            </div>

            <p className="text-[11px] sm:text-xs font-bold text-slate-600 leading-snug">
              Cocok untuk HP, Reels &amp; Shorts
            </p>
          </button>
        </div>
      </div>

      {/* Aligned Duration Segments */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500 block">
          {isEpisode ? '3. Durasi per Adegan' : '3. Durasi Klip Video'}
        </span>
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {DURATION_OPTIONS.map((opt) => {
            const isSelected = duration === opt.value;
            const creditCost = getRenderVideoCreditCost(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeDuration(opt.value)}
                className={`p-3 sm:p-4 rounded-2xl sm:rounded-3xl border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                  isSelected
                    ? 'border-amber-500 bg-amber-50/70 ring-4 ring-amber-100 shadow-sm'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 text-amber-600 font-extrabold text-xs sm:text-sm tabular-nums">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.value} Detik</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-amber-200 text-amber-900 text-[10px] sm:text-[11px] font-extrabold tabular-nums w-fit">
                    <Coins className="w-3 h-3 text-amber-500 shrink-0" />
                    <span>{formatCreditBadge(creditCost)}</span>
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-xs sm:text-base font-bold text-slate-900">
                    {opt.shortTitle}
                  </h3>
                  <p className="hidden sm:block text-xs text-slate-600 leading-snug mt-0.5">
                    {opt.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Natural Flow Action Bar (Selalu tampil di mobile & desktop) */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-4 border-t border-slate-100">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali</span>
        </button>

        <button
          type="button"
          onClick={onNext}
          className="min-h-[44px] py-3 px-6 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
        >
          <span>
            {isEpisode ? 'Susun Naskah Episode AI' : 'Susun Storyboard AI'}
          </span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
