/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STEP 3: KARAKTER SUARA (ADAPTIVE LIST & GRID)
 * File: src/components/wizard/Step3VoiceCards.tsx
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  GraduationCap,
  Mic,
  Music,
  ShieldCheck,
  Smile,
  Volume2,
  VolumeX
} from 'lucide-react';
import { MEDIA_ASSETS } from '../../config/mediaAssets';
import { VoicePreviewPreset } from '../../types';
import { playVoiceSample, stopVoicePreview } from '../../utils/audioSynthesizer';
import { AssetImage } from '../AssetImage';

interface Step3VoiceCardsProps {
  selectedVoice: string;
  noMusic: boolean;
  onSelectVoice: (voiceValue: string) => void;
  onToggleNoMusic: (next: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}

interface VoiceCardOption {
  value: string;
  preset: VoicePreviewPreset;
  title: string;
  subtitle: string;
  sampleText: string;
  pitch: number;
  rate: number;
  icon: React.ComponentType<{ className?: string }>;
  accentBg: string;
  accentText: string;
}

const VOICE_CARDS: VoiceCardOption[] = [
  {
    value: 'Anak Indonesia Ceria',
    preset: 'anak_ceria',
    title: 'Anak Indonesia Ceria',
    subtitle: 'Suara bersemangat dan ceria seperti sahabat bermain.',
    sampleText: 'Halo teman-teman! Ayo kita bertualang bersama hari ini, seru sekali!',
    pitch: 1.32,
    rate: 1.08,
    icon: Smile,
    accentBg: 'bg-amber-100',
    accentText: 'text-amber-600'
  },
  {
    value: 'Narator Dongeng Ramah',
    preset: 'narator_dongeng',
    title: 'Narator Dongeng Ramah',
    subtitle: 'Hangat dan jelas untuk menceritakan kisah ajaib.',
    sampleText: 'Pada suatu pagi yang cerah, sebuah kotak ajaib mulai bersinar di taman.',
    pitch: 1.0,
    rate: 0.94,
    icon: BookOpen,
    accentBg: 'bg-sky-100',
    accentText: 'text-sky-600'
  },
  {
    value: 'Robot Pintar Lucu',
    preset: 'robot_lucu',
    title: 'Robot Pintar Lucu',
    subtitle: 'Intonasi robotik dengan efek bip-bop futuristik.',
    sampleText: 'Bip bop! Sistem roket siap meluncur dalam tiga, dua, satu!',
    pitch: 0.55,
    rate: 0.88,
    icon: Bot,
    accentBg: 'bg-indigo-100',
    accentText: 'text-indigo-600'
  },
  {
    value: 'Profesor Bijak',
    preset: 'profesor_bijak',
    title: 'Profesor Bijak',
    subtitle: 'Tenang dan berwibawa untuk cerita penemuan hebat.',
    sampleText: 'Menarik sekali! Mari kita amati keajaiban alam semesta dari dekat.',
    pitch: 0.76,
    rate: 0.88,
    icon: GraduationCap,
    accentBg: 'bg-emerald-100',
    accentText: 'text-emerald-600'
  },
  {
    value: 'Tanpa Dialog (Musik & Efek Suara Saja)',
    preset: 'musik_sfx_saja',
    title: 'Tanpa Dialog (Musik & SFX)',
    subtitle: 'Film bercerita lewat gerakan, melodi riang, dan efek suara.',
    sampleText: '',
    pitch: 1.0,
    rate: 1.0,
    icon: Music,
    accentBg: 'bg-rose-100',
    accentText: 'text-rose-600'
  }
];

export const Step3VoiceCards: React.FC<Step3VoiceCardsProps> = ({
  selectedVoice,
  noMusic,
  onSelectVoice,
  onToggleNoMusic,
  onBack,
  onNext
}) => {
  const [playingPreset, setPlayingPreset] = useState<VoicePreviewPreset | null>(null);

  useEffect(() => {
    return () => {
      stopVoicePreview();
    };
  }, []);

  const handlePlayPreview = async (
    e: React.MouseEvent,
    card: VoiceCardOption
  ) => {
    e.stopPropagation();
    onSelectVoice(card.value);
    setPlayingPreset(card.preset);
    await playVoiceSample(card.preset, card.sampleText, card.pitch, card.rate);
    setPlayingPreset((curr) => (curr === card.preset ? null : curr));
  };

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-slate-200/80 shadow-sm space-y-5 animate-in fade-in duration-200">
      <div className="space-y-1">
        <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
          <Mic className="w-4 h-4" />
          <span>Langkah 3 · Karakter Suara</span>
        </span>
        <h2 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900">
          Siapa yang Akan Bercerita di Filmmu?
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 font-medium">
          Pilih karakter suara, atau tekan tombol speaker untuk mendengar contohnya.
        </p>
      </div>

      {/* Mobile: 1-kolom horizontal list dengan tombol audio terpisah; Tablet/Desktop: Grid 2-3 kolom */}
      <div className="flex flex-col gap-3 md:grid md:grid-cols-2 xl:grid-cols-3 md:gap-4">
        {VOICE_CARDS.map((card) => {
          const Icon = card.icon;
          const isSelected = selectedVoice === card.value;
          const isPlaying = playingPreset === card.preset;
          const avatarAsset = MEDIA_ASSETS.voices[card.preset];

          return (
            <div
              key={card.value}
              className={`rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border-2 transition-all flex md:flex-col items-center md:items-stretch justify-between gap-3 sm:gap-4 ${
                isSelected
                  ? 'border-emerald-500 bg-emerald-50/50 ring-4 ring-emerald-100 shadow-sm'
                  : 'border-slate-200 bg-slate-50/40 hover:bg-white hover:border-slate-300'
              }`}
            >
              {/* Selectable Info Zone */}
              <button
                type="button"
                onClick={() => onSelectVoice(card.value)}
                className="flex md:flex-col items-center md:items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="flex items-center justify-between md:w-full shrink-0">
                  <div
                    className={`w-12 h-12 rounded-2xl overflow-hidden ${card.accentBg} ${card.accentText} flex items-center justify-center shrink-0`}
                  >
                    <AssetImage
                      src={avatarAsset.src}
                      alt={avatarAsset.alt}
                      fallback={<Icon className="w-6 h-6" />}
                    />
                  </div>
                  {isSelected && (
                    <span className="hidden md:flex w-7 h-7 rounded-full bg-emerald-500 text-white items-center justify-center shadow-xs">
                      <Check className="w-4 h-4 stroke-[3]" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                      {card.title}
                    </h3>
                    {isSelected && (
                      <Check className="w-4 h-4 text-emerald-600 md:hidden shrink-0 stroke-[3]" />
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-snug mt-0.5 line-clamp-2">
                    {card.subtitle}
                  </p>
                </div>
              </button>

              {/* Separate Audio Preview Button (44px+ touch target on mobile) */}
              <button
                type="button"
                onClick={(e) => handlePlayPreview(e, card)}
                aria-label={`Dengar contoh suara ${card.title}`}
                className={`min-w-[44px] min-h-[44px] px-3 md:w-full md:py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 ${
                  isPlaying
                    ? 'bg-emerald-600 text-white animate-pulse'
                    : 'bg-white border border-slate-200 hover:border-emerald-400 text-slate-800 shadow-2xs'
                }`}
              >
                <Volume2
                  className={`w-4 h-4 shrink-0 ${
                    isPlaying ? 'text-white' : 'text-emerald-600'
                  }`}
                />
                <span className="hidden md:inline">
                  {isPlaying ? 'Sedang Memutar...' : 'Dengar Contoh Suara'}
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Saklar Tanpa Musik (Gaya Islami) */}
      <button
        type="button"
        role="switch"
        aria-checked={noMusic}
        onClick={() => onToggleNoMusic(!noMusic)}
        className={`w-full p-4 sm:p-5 rounded-2xl sm:rounded-3xl border-2 text-left transition-all cursor-pointer flex items-start justify-between gap-4 ${
          noMusic
            ? 'border-emerald-500 bg-emerald-50/70 ring-4 ring-emerald-100 shadow-sm'
            : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-300'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
              noMusic
                ? 'bg-emerald-600 text-white'
                : 'bg-white border border-slate-200 text-emerald-700'
            }`}
          >
            {noMusic ? <VolumeX className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Tanpa Musik (Gaya Islami)
              </h3>
              {noMusic && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  Gaya Islami · Tanpa Musik
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Suara dialog/narasi dan efek suara alam yang lembut (langkah kaki, angin, burung, air) tetap aktif, sementara musik latar, instrumen, lagu, melodi, dan denting lonceng dinonaktifkan.
            </p>
          </div>
        </div>

        <span
          aria-hidden="true"
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors mt-1 ${
            noMusic ? 'bg-emerald-600' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              noMusic ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </span>
      </button>

      {/* Natural Flow Action Bar (Selalu tampil di mobile & desktop) */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-4 border-t border-slate-100">
        <button
          type="button"
          onClick={() => {
            stopVoicePreview();
            onBack();
          }}
          className="min-h-[44px] py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali</span>
        </button>

        <button
          type="button"
          onClick={() => {
            stopVoicePreview();
            onNext();
          }}
          className="min-h-[44px] py-3 px-6 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
        >
          <span>Lanjut ke Format &amp; Durasi</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
