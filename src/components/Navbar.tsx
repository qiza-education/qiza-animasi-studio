/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - RESPONSIVE NAVBAR & MOBILE BOTTOM TAB BAR
 * File: src/components/Navbar.tsx
 */

import React from 'react';
import { Clapperboard, Coins, FolderHeart, LogOut, ShieldCheck, Sparkles } from 'lucide-react';
import { formatStudentBalance } from '../config/credits';
import { QizaStudent } from '../types';

interface NavbarProps {
  student: QizaStudent;
  activeTab: 'wizard' | 'gallery' | 'admin';
  onChangeTab: (tab: 'wizard' | 'gallery' | 'admin') => void;
  onLogout: () => void;
  projectsCount: number;
}

export const Navbar: React.FC<NavbarProps> = ({
  student,
  activeTab,
  onChangeTab,
  onLogout,
  projectsCount
}) => {
  return (
    <>
      <header className="bg-white/95 backdrop-blur-md border-b border-amber-100 sticky top-0 z-40">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 xl:px-12 h-16 flex items-center justify-between gap-3 md:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-amber-500 to-rose-500 flex items-center justify-center text-white shadow-sm shrink-0">
              <Clapperboard className="w-5 h-5" />
            </div>
            <span className="font-display text-base sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
              Keeps &amp; Kids <span className="text-amber-500">Animasi</span>
            </span>
          </div>

          {/* Zone 2: Desktop Navigation Tabs (hidden on < md) */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-bold">
            <button
              type="button"
              onClick={() => onChangeTab('wizard')}
              className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'wizard'
                  ? 'border-amber-500 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Studio Animasi</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTab('gallery')}
              className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'gallery'
                  ? 'border-amber-500 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <FolderHeart className="w-4 h-4 text-rose-500" />
              <span>Karyaku ({projectsCount})</span>
            </button>

            {student.isAdmin && (
              <button
                type="button"
                onClick={() => onChangeTab('admin')}
                className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'admin'
                    ? 'border-indigo-600 text-indigo-950'
                    : 'border-transparent text-slate-500 hover:text-indigo-700'
                }`}
              >
                <ShieldCheck className="w-4 h-4 text-indigo-600" />
                <span>Library Admin</span>
              </button>
            )}
          </nav>

          {/* Zone 3: Student Name (desktop), Credit Badge & Logout */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-700 font-bold truncate max-w-[150px]">
              {student.name}
            </span>

            <div
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-extrabold whitespace-nowrap tabular-nums"
              title={student.isUnlimited ? 'Akses Unlimited' : 'Saldo Kredit Belajar'}
            >
              <Coins className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>{formatStudentBalance(student.credits, student.isUnlimited)}</span>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              title="Keluar dari sesi studio"
              aria-label="Keluar dari sesi studio"
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Tab Bar (< 768px) */}
      <nav
        aria-label="Navigasi Utama Mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-amber-100 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,23,42,0.06)]"
      >
        <div className={`grid ${student.isAdmin ? 'grid-cols-3' : 'grid-cols-2'} gap-2 px-3 py-1.5`}>
          <button
            type="button"
            onClick={() => onChangeTab('wizard')}
            className={`min-h-[44px] rounded-2xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'wizard'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Buat Animasi</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('gallery')}
            className={`min-h-[44px] rounded-2xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'gallery'
                ? 'bg-amber-500 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <FolderHeart className="w-4 h-4 shrink-0" />
            <span>Karyaku ({projectsCount})</span>
          </button>

          {student.isAdmin && (
            <button
              type="button"
              onClick={() => onChangeTab('admin')}
              className={`min-h-[44px] rounded-2xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'admin'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Admin</span>
            </button>
          )}
        </div>
      </nav>
    </>
  );
};
