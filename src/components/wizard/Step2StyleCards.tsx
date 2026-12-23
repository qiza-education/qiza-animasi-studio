/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STEP 2: PILIH GAYA VISUAL (ASSET REGISTRY + SVG)
 * File: src/components/wizard/Step2StyleCards.tsx
 */

import React from 'react';
import { ArrowLeft, ArrowRight, Check, Palette, ShieldCheck } from 'lucide-react';
import { MEDIA_ASSETS, VisualStyleKey } from '../../config/mediaAssets';
import { AssetImage } from '../AssetImage';

interface Step2StyleCardsProps {
  selectedStyle: string;
  facelessCharacter: boolean;
  onSelectStyle: (styleValue: string) => void;
  onToggleFacelessCharacter: (next: boolean) => void;
  onBack: () => void;
  onNext: () => void;
}

interface StyleCardItem {
  assetKey: VisualStyleKey;
  value: string;
  title: string;
  subtitle: string;
  palette: string[];
  renderFallbackSvg: () => React.ReactNode;
}

export const STYLE_CARDS: StyleCardItem[] = [
  {
    assetKey: 'cartoon3d',
    value: '3D Pixar Cartoon',
    title: 'Kartun 3D',
    subtitle: 'Karakter bulat menggemaskan dan pencahayaan lembut ala bioskop.',
    palette: ['#38BDF8', '#F59E0B', '#FB7185', '#FEF3C7'],
    renderFallbackSvg: () => (
      <svg viewBox="0 0 280 175" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="pixarSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0EA5E9" />
            <stop offset="100%" stopColor="#BAE6FD" />
          </linearGradient>
          <radialGradient id="pixarOrb" cx="35%" cy="30%" r="65%">
            <stop offset="0%" stopColor="#FDE047" />
            <stop offset="55%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#C2410C" />
          </radialGradient>
        </defs>
        <rect width="280" height="175" fill="url(#pixarSky)" />
        <ellipse cx="140" cy="158" rx="130" ry="30" fill="#34D399" />
        <circle cx="220" cy="46" r="22" fill="#FB7185" />
        <circle cx="122" cy="94" r="40" fill="url(#pixarOrb)" />
        <ellipse cx="108" cy="74" rx="14" ry="8" fill="#FFFFFF" opacity="0.45" transform="rotate(-25 108 74)" />
        <circle cx="109" cy="92" r="7" fill="#0F172A" />
        <circle cx="135" cy="92" r="7" fill="#0F172A" />
        <circle cx="111" cy="89" r="2.5" fill="#FFFFFF" />
        <circle cx="137" cy="89" r="2.5" fill="#FFFFFF" />
        <path d="M 111 106 Q 122 116 133 106" stroke="#7C2D12" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      </svg>
    )
  },
  {
    assetKey: 'adventureAnime',
    value: 'Anime Petualangan',
    title: 'Anime Petualangan',
    subtitle: 'Garis tegas dinamis, langit senja, dan kilau animasi petualangan.',
    palette: ['#312E81', '#F43F5E', '#FBBF24', '#E0E7FF'],
    renderFallbackSvg: () => (
      <svg viewBox="0 0 280 175" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="animeSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E1B4B" />
            <stop offset="60%" stopColor="#6D28D9" />
            <stop offset="100%" stopColor="#FB7185" />
          </linearGradient>
        </defs>
        <rect width="280" height="175" fill="url(#animeSky)" />
        <circle cx="198" cy="56" r="26" fill="#FDE68A" opacity="0.92" />
        <polygon points="0,175 65,98 135,175" fill="#312E81" />
        <polygon points="95,175 175,88 265,175" fill="#1E1B4B" />
        <path d="M 75 142 Q 105 122 132 134 Q 112 144 82 150 Z" fill="#F43F5E" />
        <circle cx="140" cy="118" r="14" fill="#0F172A" />
        <rect x="130" y="132" width="20" height="43" rx="6" fill="#0F172A" />
        <path d="M 48 34 L 51 42 L 59 45 L 51 48 L 48 56 L 45 48 L 37 45 L 45 42 Z" fill="#FDE047" />
      </svg>
    )
  },
  {
    assetKey: 'claymation',
    value: 'Claymation Stop-Motion',
    title: 'Claymation',
    subtitle: 'Tekstur tanah liat buatan tangan yang gempal dan hangat.',
    palette: ['#D97706', '#10B981', '#EF4444', '#FDE68A'],
    renderFallbackSvg: () => (
      <svg viewBox="0 0 280 175" className="w-full h-full" aria-hidden="true">
        <rect width="280" height="175" fill="#FEF3C7" />
        <path d="M 0 134 Q 70 102 145 130 T 280 122 L 280 175 L 0 175 Z" fill="#10B981" />
        <rect x="208" y="96" width="16" height="44" rx="6" fill="#92400E" />
        <circle cx="216" cy="84" r="24" fill="#34D399" />
        <rect x="78" y="72" width="66" height="64" rx="28" fill="#F97316" />
        <circle cx="102" cy="94" r="10" fill="#FFFFFF" />
        <circle cx="126" cy="94" r="10" fill="#FFFFFF" />
        <circle cx="104" cy="95" r="4.5" fill="#1E293B" />
        <circle cx="128" cy="95" r="4.5" fill="#1E293B" />
        <path d="M 104 114 Q 114 122 124 114" stroke="#7C2D12" strokeWidth="4" fill="none" strokeLinecap="round" />
        <circle cx="48" cy="42" r="18" fill="#FBBF24" />
      </svg>
    )
  },
  {
    assetKey: 'watercolorStorybook',
    value: 'Watercolor Storybook',
    title: 'Dongeng Cat Air',
    subtitle: 'Sapuan warna lembut di atas kertas bertekstur seperti buku cerita.',
    palette: ['#7DD3FC', '#F9A8D4', '#C4B5FD', '#FFFBEB'],
    renderFallbackSvg: () => (
      <svg viewBox="0 0 280 175" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="paperBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="100%" stopColor="#FCE7F3" />
          </linearGradient>
        </defs>
        <rect width="280" height="175" fill="url(#paperBg)" />
        <ellipse cx="90" cy="56" rx="68" ry="30" fill="#BAE6FD" opacity="0.65" />
        <ellipse cx="190" cy="48" rx="58" ry="26" fill="#DDD6FE" opacity="0.6" />
        <path d="M 0 138 Q 90 110 180 136 T 280 126 L 280 175 L 0 175 Z" fill="#A7F3D0" opacity="0.8" />
        <rect x="112" y="92" width="56" height="46" rx="6" fill="#FDE68A" />
        <polygon points="102,96 140,64 178,96" fill="#F472B6" />
        <rect x="132" y="112" width="16" height="26" rx="8" fill="#9D174D" />
        <path d="M 224 36 A 14 14 0 1 0 240 54 A 11 11 0 1 1 224 36 Z" fill="#FBBF24" />
      </svg>
    )
  },
  {
    assetKey: 'lego',
    value: 'Lego',
    title: 'Lego',
    subtitle: 'Animasi stop-motion balok plastik & minifigure.',
    palette: ['#EF4444', '#3B82F6', '#FACC15', '#22C55E'],
    renderFallbackSvg: () => (
      <svg viewBox="0 0 280 175" className="w-full h-full" aria-hidden="true">
        <rect width="280" height="175" fill="#E0F2FE" />
        <rect x="0" y="136" width="280" height="39" fill="#22C55E" />
        <rect x="44" y="98" width="52" height="38" rx="3" fill="#EF4444" />
        <rect x="52" y="91" width="12" height="7" rx="2" fill="#DC2626" />
        <rect x="76" y="91" width="12" height="7" rx="2" fill="#DC2626" />
        <rect x="56" y="64" width="40" height="34" rx="3" fill="#3B82F6" />
        <rect x="134" y="48" width="32" height="30" rx="6" fill="#FACC15" />
        <rect x="142" y="41" width="16" height="7" rx="2" fill="#EAB308" />
        <circle cx="144" cy="60" r="3" fill="#1E293B" />
        <circle cx="156" cy="60" r="3" fill="#1E293B" />
        <path d="M 143 68 Q 150 73 157 68" stroke="#1E293B" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <rect x="128" y="78" width="44" height="58" rx="4" fill="#2563EB" />
        <rect x="196" y="106" width="44" height="30" rx="3" fill="#FACC15" />
        <rect x="204" y="99" width="10" height="7" rx="2" fill="#EAB308" />
        <rect x="222" y="99" width="10" height="7" rx="2" fill="#EAB308" />
      </svg>
    )
  },
  {
    assetKey: 'roblox',
    value: 'Roblox',
    title: 'Roblox',
    subtitle: 'Dunia game 3D avatar kotak mulus & map warna-warni.',
    palette: ['#0EA5E9', '#F43F5E', '#A855F7', '#FACC15'],
    renderFallbackSvg: () => (
      <svg viewBox="0 0 280 175" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="robloxSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#E0F2FE" />
          </linearGradient>
        </defs>
        <rect width="280" height="175" fill="url(#robloxSky)" />
        <rect x="24" y="124" width="66" height="22" rx="6" fill="#A855F7" />
        <rect x="108" y="138" width="76" height="22" rx="6" fill="#10B981" />
        <rect x="198" y="110" width="58" height="22" rx="6" fill="#F43F5E" />
        <rect x="124" y="44" width="38" height="34" rx="8" fill="#FDE047" />
        <circle cx="136" cy="59" r="3.2" fill="#0F172A" />
        <circle cx="150" cy="59" r="3.2" fill="#0F172A" />
        <path d="M 136 67 Q 143 72 150 67" stroke="#0F172A" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <rect x="118" y="80" width="50" height="44" rx="8" fill="#2563EB" />
        <rect x="102" y="82" width="14" height="36" rx="6" fill="#FDE047" />
        <rect x="170" y="82" width="14" height="36" rx="6" fill="#FDE047" />
        <rect x="120" y="124" width="21" height="22" rx="5" fill="#1E293B" />
        <rect x="145" y="124" width="21" height="22" rx="5" fill="#1E293B" />
      </svg>
    )
  },
  {
    assetKey: 'minecraft',
    value: 'Minecraft',
    title: 'Minecraft',
    subtitle: 'Dunia voxel pixel-art serba kubus & tekstur kotak.',
    palette: ['#4ADE80', '#78350F', '#60A5FA', '#A3E635'],
    renderFallbackSvg: () => (
      <svg viewBox="0 0 280 175" className="w-full h-full" aria-hidden="true">
        <rect width="280" height="175" fill="#93C5FD" />
        <rect x="28" y="24" width="44" height="14" fill="#FFFFFF" />
        <rect x="196" y="34" width="52" height="14" fill="#FFFFFF" />
        <rect x="0" y="126" width="280" height="14" fill="#4ADE80" />
        <rect x="0" y="140" width="280" height="35" fill="#78350F" />
        <rect x="210" y="84" width="18" height="42" fill="#92400E" />
        <rect x="192" y="54" width="54" height="34" fill="#16A34A" />
        <rect x="116" y="50" width="36" height="36" fill="#FDBA74" />
        <rect x="116" y="50" width="36" height="10" fill="#451A03" />
        <rect x="122" cy="65" y="65" width="7" height="5" fill="#FFFFFF" />
        <rect x="126" y="65" width="4" height="5" fill="#1D4ED8" />
        <rect x="139" y="65" width="7" height="5" fill="#FFFFFF" />
        <rect x="139" y="65" width="4" height="5" fill="#1D4ED8" />
        <rect x="128" y="74" width="12" height="4" fill="#7C2D12" />
        <rect x="116" y="86" width="36" height="40" fill="#06B6D4" />
        <rect x="102" y="86" width="14" height="34" fill="#FDBA74" />
        <rect x="152" y="86" width="14" height="34" fill="#FDBA74" />
      </svg>
    )
  }
];

export const Step2StyleCards: React.FC<Step2StyleCardsProps> = ({
  selectedStyle,
  facelessCharacter,
  onSelectStyle,
  onToggleFacelessCharacter,
  onBack,
  onNext
}) => {
  return (
    <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-slate-200/80 shadow-sm space-y-5 animate-in fade-in duration-200">
      <div className="space-y-1">
        <span className="text-xs font-extrabold uppercase tracking-wider text-sky-600 flex items-center gap-1.5">
          <Palette className="w-4 h-4" />
          <span>Langkah 2 · Gaya Visual</span>
        </span>
        <h2 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900">
          Pilih Tampilan Dunia Animasi Kamu
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 font-medium">
          Ketuk salah satu kartu gaya visual berikut untuk melihat perbedaannya.
        </p>
      </div>

      {/* Responsive 2 -> 3 -> 4 Columns */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {STYLE_CARDS.map((card) => {
          const isSelected =
            selectedStyle === card.value ||
            (card.value === 'Lego' &&
              (selectedStyle === 'Toy Brick World' || selectedStyle === 'toyBlocks'));
          const asset = MEDIA_ASSETS.styles[card.assetKey];
          return (
            <button
              key={card.value}
              type="button"
              onClick={() => onSelectStyle(card.value)}
              className={`rounded-2xl sm:rounded-3xl border-2 overflow-hidden text-left transition-all cursor-pointer flex flex-col justify-between bg-white ${
                isSelected
                  ? 'border-amber-500 ring-4 ring-amber-200/70 shadow-md'
                  : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
              }`}
            >
              <div className="relative aspect-[16/10] w-full bg-slate-100 overflow-hidden border-b border-slate-100">
                <AssetImage
                  src={asset.src}
                  alt={asset.alt}
                  fallback={card.renderFallbackSvg()}
                />
                {isSelected && (
                  <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-md">
                    <Check className="w-4 h-4 stroke-[3]" />
                  </div>
                )}
              </div>

              <div className="p-3 sm:p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 leading-snug">
                    {card.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed mt-1 line-clamp-2">
                    {card.subtitle}
                  </p>
                </div>

                <div className="flex items-center gap-1 pt-2 border-t border-slate-100">
                  {card.palette.map((hex) => (
                    <span
                      key={hex}
                      style={{ backgroundColor: hex }}
                      className="w-4 h-4 rounded-full border border-slate-200"
                      title={hex}
                    />
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Saklar Karakter Tanpa Mata (Gaya Islami) */}
      <button
        type="button"
        role="switch"
        aria-checked={facelessCharacter}
        onClick={() => onToggleFacelessCharacter(!facelessCharacter)}
        className={`w-full p-4 sm:p-5 rounded-2xl sm:rounded-3xl border-2 text-left transition-all cursor-pointer flex items-start justify-between gap-4 ${
          facelessCharacter
            ? 'border-emerald-500 bg-emerald-50/70 ring-4 ring-emerald-100 shadow-sm'
            : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50 hover:border-slate-300'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
              facelessCharacter
                ? 'bg-emerald-600 text-white'
                : 'bg-white border border-slate-200 text-emerald-700'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                Karakter Tanpa Mata (Gaya Islami)
              </h3>
              {facelessCharacter && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold uppercase tracking-wider">
                  Gaya Islami · Tanpa Mata
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Mengubah tampilan menjadi siluet minimalis atau gaya 2D datar tanpa lekukan mata, hidung, dan mulut (menggunakan sudut kamera belakang/samping), bukan wajah 3D realistis.
            </p>
          </div>
        </div>

        <span
          aria-hidden="true"
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors mt-1 ${
            facelessCharacter ? 'bg-emerald-600' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              facelessCharacter ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </span>
      </button>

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
          <span>Lanjut ke Suara</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
