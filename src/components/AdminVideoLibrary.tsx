/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - ADMIN VIDEO LIBRARY (OWNER-ONLY)
 * File: src/components/AdminVideoLibrary.tsx
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { getStyleDisplayLabel } from '../config/mediaAssets';
import {
  fetchAdminBotErrors,
  fetchAdminVideos,
  fetchProtectedStudioVideo,
  getAdminVideoDownloadUrl,
  SessionExpiredError,
  testAdminTelegramAlert,
  toSafeString
} from '../services/studioApi';
import { AdminBotErrorItem, AdminVideoItem } from '../types';

interface AdminVideoLibraryProps {
  onSessionExpired: (message: string) => void;
}

const ADMIN_KEY_STORAGE = 'qiza_animasi_admin_key_tmp';

function formatDateTimeWib(iso?: string | null): string {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const AdminVideoLibrary: React.FC<AdminVideoLibraryProps> = ({
  onSessionExpired
}) => {
  const [videos, setVideos] = useState<AdminVideoItem[]>([]);
  const [botErrors, setBotErrors] = useState<AdminBotErrorItem[]>([]);
  const [activeTab, setActiveTab] = useState<'videos' | 'errors'>('videos');
  const [telegramTestMsg, setTelegramTestMsg] = useState('');
  const [isTestingTelegram, setIsTestingTelegram] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [statusFilter, setStatusFilter] = useState('all');
  const [styleFilter, setStyleFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [adminKey, setAdminKey] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [expandedErrorId, setExpandedErrorId] = useState<string | null>(null);

  const [previewTitle, setPreviewTitle] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const loadVideos = async (overrideKey?: string) => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const keyToUse = overrideKey !== undefined ? overrideKey : adminKey;
      const [data, errData] = await Promise.all([
        fetchAdminVideos(
          {
            status: statusFilter,
            style: styleFilter,
            search: searchQuery.trim()
          },
          keyToUse
        ),
        fetchAdminBotErrors(15, keyToUse).catch(() => ({ errors: [] as AdminBotErrorItem[] }))
      ]);
      setVideos(data.videos || []);
      setBotErrors(errData.errors || []);
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setErrorMsg(toSafeString(err?.message ?? err, 'Gagal memuat library admin.'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadVideos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, styleFilter]);

  const handleTestTelegram = async () => {
    setIsTestingTelegram(true);
    setTelegramTestMsg('');
    try {
      const res = await testAdminTelegramAlert(adminKey);
      setTelegramTestMsg(
        res.sent ? `Telegram OK (${res.refId || 'TEST'})` : 'Telegram belum terkonfigurasi.'
      );
    } catch (err: any) {
      setTelegramTestMsg(toSafeString(err?.message ?? err, 'Gagal tes Telegram.'));
    } finally {
      setIsTestingTelegram(false);
    }
  };

  const handleSaveKey = (next: string) => {
    setAdminKey(next);
    try {
      if (next.trim()) sessionStorage.setItem(ADMIN_KEY_STORAGE, next.trim());
      else sessionStorage.removeItem(ADMIN_KEY_STORAGE);
    } catch {
      // ignore
    }
  };

  const handlePreview = async (item: AdminVideoItem) => {
    if (!item.video_url) return;
    setPreviewTitle(`${item.title} (${item.user_name})`);
    setIsLoadingPreview(true);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    try {
      const { objectUrl } = await fetchProtectedStudioVideo(item.video_url);
      previewUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
    } catch (err: any) {
      setErrorMsg(toSafeString(err?.message ?? err, 'Gagal memutar preview video.'));
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleDownload = async (item: AdminVideoItem) => {
    const url = getAdminVideoDownloadUrl(item.id);
    try {
      const headers: Record<string, string> = {};
      if (adminKey.trim()) headers['x-admin-key'] = adminKey.trim();
      const storedToken = localStorage.getItem('qiza_animasi_session_token');
      if (storedToken) headers.Authorization = `Bearer ${storedToken}`;

      const res = await fetch(url, { credentials: 'include', headers });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || 'Gagal mengunduh file MP4.');
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      const slug = (item.title || 'video-qiza')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      a.download = `${slug || 'video-qiza'}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
    } catch (err: any) {
      setErrorMsg(toSafeString(err?.message ?? err, 'Gagal mengunduh video.'));
    }
  };

  const statusBadge = (status: AdminVideoItem['status']) => {
    switch (status) {
      case 'completed':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'processing':
        return 'bg-sky-100 text-sky-800 border-sky-200';
      case 'queued':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'failed':
        return 'bg-rose-100 text-rose-800 border-rose-200';
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-slate-200 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Owner-Only · Library Video Admin</span>
            </span>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Semua Video &amp; Antrean Studio Siswa
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              Pantau seluruh job aktif, video selesai, dan log error dari siswa secara terpusat.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('videos')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  activeTab === 'videos' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Video ({videos.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('errors')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  activeTab === 'errors' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                }`}
              >
                Error &amp; Recovery ({botErrors.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleTestTelegram()}
              disabled={isTestingTelegram}
              className="min-h-[44px] px-3 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm cursor-pointer disabled:opacity-60"
            >
              {isTestingTelegram ? 'Mengirim...' : 'Tes Telegram'}
            </button>
            <button
              type="button"
              onClick={() => void loadVideos()}
              disabled={isLoading}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>Refresh Data</span>
            </button>
          </div>
        </div>
        {telegramTestMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-800">
            {telegramTestMsg}
          </div>
        )}

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadVideos();
              }}
              placeholder="Cari nama, user_id, judul..."
              className="w-full min-h-[42px] pl-10 pr-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:border-indigo-400"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white font-semibold text-slate-700"
          >
            <option value="all">Semua Status</option>
            <option value="completed">Selesai (Completed)</option>
            <option value="processing">Diproses (Processing)</option>
            <option value="queued">Antrean (Queued)</option>
            <option value="failed">Gagal (Failed)</option>
          </select>

          <select
            value={styleFilter}
            onChange={(e) => setStyleFilter(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white font-semibold text-slate-700"
          >
            <option value="all">Semua Gaya Visual</option>
            <option value="3d pixar cartoon">Kartun 3D</option>
            <option value="anime petualangan">Anime Petualangan</option>
            <option value="claymation">Claymation</option>
            <option value="watercolor storybook">Dongeng Cat Air</option>
            <option value="lego">Lego</option>
            <option value="roblox">Roblox</option>
            <option value="minecraft">Minecraft</option>
          </select>

          <div className="relative">
            <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={adminKey}
              onChange={(e) => handleSaveKey(e.target.value)}
              placeholder="Admin Key (opsional)"
              className="w-full min-h-[42px] pl-10 pr-3 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:border-indigo-400"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {(isLoadingPreview || previewUrl) && (
          <div className="bg-slate-950 rounded-3xl p-4 sm:p-5 text-white space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Film className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-bold text-xs sm:text-sm truncate">{previewTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
                  previewUrlRef.current = null;
                  setPreviewUrl(null);
                }}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Tutup preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isLoadingPreview ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-300">
                <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
                <span>Memuat video...</span>
              </div>
            ) : (
              previewUrl && (
                <video
                  src={previewUrl}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="w-full max-h-[55vh] rounded-2xl bg-black object-contain"
                />
              )
            )}
          </div>
        )}

        {activeTab === 'errors' ? (
          botErrors.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
              Belum ada log error tercatat.
            </div>
          ) : (
            <div className="space-y-2.5">
              {botErrors.map((err) => (
                <div
                  key={err.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 font-bold">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white font-mono text-[10px]">
                        {err.ref_id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${
                          err.resolution_status === 'resolved_auto'
                            ? 'bg-emerald-100 text-emerald-800'
                            : err.resolution_status === 'escalated_telegram'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {err.resolution_status || 'logged'}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-[10px]">
                        {err.category || err.code || 'ERROR'}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-[10px]">
                        Retry: {err.auto_retry_count ?? 0}x
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {formatDateTimeWib(err.created_at)}
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-700">
                    {err.route || '-'} · {err.user_name || '-'} ({err.creator_id || '-'})
                    {err.job_id ? ` · job=${err.job_id}` : ''}
                  </p>
                  {err.action_hint && (
                    <p className="text-[11px] text-indigo-700 font-semibold">
                      Saran: {err.action_hint}
                    </p>
                  )}
                  {err.error_internal && (
                    <pre className="whitespace-pre-wrap break-words font-mono text-[10px] text-slate-700 bg-white border border-slate-200 rounded-xl p-2">
                      {err.error_internal}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )
        ) : videos.length === 0 && !isLoading ? (
          <div className="py-12 text-center text-sm text-slate-500 font-semibold">
            Belum ada video atau job yang cocok dengan filter ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {videos.map((item) => {
              const isErrOpen = expandedErrorId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-sm text-slate-900 truncate">
                          {item.title}
                        </h3>
                        <p className="text-[11px] font-bold text-slate-600 truncate">
                          {item.user_name} · <span className="font-mono">{item.creator_id}</span>
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border shrink-0 ${statusBadge(
                          item.status
                        )}`}
                      >
                        {item.status}
                      </span>
                    </div>

                    {item.idea && (
                      <p className="text-xs text-slate-600 line-clamp-2">{item.idea}</p>
                    )}

                    <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700">
                        {getStyleDisplayLabel(item.style)}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700">
                        {item.aspect_ratio === 'portrait' ? '9:16' : '16:9'}
                      </span>
                      {item.refunded && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900">
                          Refunded
                        </span>
                      )}
                      {item.ref_id && (
                        <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 font-mono">
                          {item.ref_id}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500">
                      {formatDateTimeWib(item.created_at)}
                    </p>

                    {item.error_internal && (
                      <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setExpandedErrorId(isErrOpen ? null : item.id)}
                          className="w-full flex items-center justify-between text-rose-800 font-bold cursor-pointer"
                        >
                          <span>Detail Error ({item.ref_id || 'LOG'})</span>
                          {isErrOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {isErrOpen && (
                          <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[10px] text-rose-900">
                            {item.error_internal}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70">
                    {item.video_url ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handlePreview(item)}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Putar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownload(item)}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh MP4</span>
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400">
                        {item.job_id ? `Job: ${item.job_id.slice(0, 12)}...` : 'Belum ada file MP4'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
