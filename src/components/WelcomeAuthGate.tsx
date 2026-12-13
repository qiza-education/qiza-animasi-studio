/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - SSO WELCOME & AUTH GATE
 * File: src/components/WelcomeAuthGate.tsx
 */

import React from 'react';
import { ExternalLink, Loader2, ShieldAlert } from 'lucide-react';
import { MEDIA_ASSETS } from '../config/mediaAssets';
import { AssetImage } from './AssetImage';

interface WelcomeAuthGateProps {
  isValidating: boolean;
  errorMessage?: string;
}

export const WelcomeAuthGate: React.FC<WelcomeAuthGateProps> = ({
  isValidating,
  errorMessage
}) => {
  return (
    <div className="min-h-screen bg-[#FFFDF8] flex items-center justify-center p-4 sm:p-8">
      <div className="max-w-lg w-full bg-white rounded-3xl p-6 sm:p-9 border-2 border-amber-200 shadow-xl text-center space-y-6">
        {/* Welcome Hero Visual (Central Asset Registry + SVG Fallback) */}
        <div className="w-full max-w-[260px] aspect-[16/10] mx-auto rounded-2xl overflow-hidden border border-amber-100 bg-amber-50/60 flex items-center justify-center">
          {isValidating ? (
            <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
          ) : (
            <AssetImage
              src={MEDIA_ASSETS.welcomeHero.src}
              alt={MEDIA_ASSETS.welcomeHero.alt}
              fallback={
                <svg viewBox="0 0 260 160" className="w-full h-full" aria-hidden="true">
                  <defs>
                    <linearGradient id="welcomeBg" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#FEF3C7" />
                      <stop offset="100%" stopColor="#FFE4E6" />
                    </linearGradient>
                  </defs>
                  <rect width="260" height="160" fill="url(#welcomeBg)" />
                  <circle cx="210" cy="36" r="18" fill="#FBBF24" opacity="0.85" />
                  <rect x="65" y="48" width="130" height="82" rx="14" fill="#1E293B" />
                  <rect x="74" y="57" width="112" height="64" rx="8" fill="#38BDF8" />
                  <polygon points="122,74 148,89 122,104" fill="#FFFFFF" />
                  <path d="M 65 44 L 195 44 L 188 32 L 72 32 Z" fill="#F59E0B" />
                </svg>
              }
            />
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-amber-600">
            Kelas Qiza · Studio Animasi AI
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            {isValidating
              ? 'Sedang Membuka Pintu Studio...'
              : 'Selamat Datang di Studio Animasi AI!'}
          </h1>
          <p className="text-sm text-slate-600 font-medium leading-relaxed">
            {isValidating
              ? 'Kami sedang memeriksa tiket masukmu dari Portal Utama Kelas Qiza. Tunggu sebentar ya.'
              : 'Untuk mulai membuat film animasi AI pertamamu dan menyimpan karya ke galeri, silakan masuk melalui Portal Utama Kelas Qiza terlebih dahulu.'}
          </p>
        </div>

        {errorMessage && !isValidating && (
          <div
            role="alert"
            className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-bold flex items-start gap-2.5 text-left"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {!isValidating && (
          <div className="pt-1 space-y-3">
            <a
              href="https://qiza.my.id"
              className="w-full min-h-[48px] py-3.5 px-6 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all"
            >
              <span>Masuk Lewat Portal Kelas Qiza</span>
              <ExternalLink className="w-4 h-4" />
            </a>
            <p className="text-xs text-slate-400 font-medium">
              Domain Resmi: animasi.qiza.my.id
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
