/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - KARYAKU & GABUNG ADEGAN (FLUID GALLERY)
 * File: src/components/MyProjectsGallery.tsx
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  Coins,
  Download,
  Film,
  FolderHeart,
  Layers,
  Loader2,
  Play,
  PlusCircle,
  RefreshCw,
  Square,
  Trash2,
  X
} from 'lucide-react';
import { CREDIT_COSTS, formatCreditBadge } from '../config/credits';
import { getStyleDisplayLabel, MEDIA_ASSETS } from '../config/mediaAssets';
import {
  deleteProject,
  fetchProtectedStudioVideo,
  getStudioJobStatus,
  listMyStudioJobs,
  mergeStudioVideos,
  SessionExpiredError,
  toSafeString
} from '../services/studioApi';
import { AnimationProject, PersistedStudioJob, ProjectSceneRecord } from '../types';
import { AssetImage } from './AssetImage';

interface MyProjectsGalleryProps {
  projects: AnimationProject[];
  storageAvailable: boolean;
  isLoading: boolean;
  errorMessage: string;
  onRefresh: () => void;
  onProjectDeleted: (id: string) => void;
  onContinueProject: (project: AnimationProject) => void;
  onStartNewProject: () => void;
  onSessionExpired: (message: string) => void;
}

export const MyProjectsGallery: React.FC<MyProjectsGalleryProps> = ({
  projects,
  storageAvailable,
  isLoading,
  errorMessage,
  onRefresh,
  onProjectDeleted,
  onContinueProject,
  onStartNewProject,
  onSessionExpired
}) => {
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [galleryError, setGalleryError] = useState('');

  // Preview Video Modal State
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  // Merge State
  const [isMerging, setIsMerging] = useState(false);
  const [mergeError, setMergeError] = useState('');
  const [mergedVideoUrl, setMergedVideoUrl] = useState<string | null>(null);
  const [mergedFileName, setMergedFileName] = useState('film-gabungan-qiza.mp4');
  const [serverJobs, setServerJobs] = useState<PersistedStudioJob[]>([]);

  const previewUrlRef = useRef<string | null>(null);
  const mergedUrlRef = useRef<string | null>(null);

  const loadServerJobs = async () => {
    try {
      const data = await listMyStudioJobs();
      setServerJobs(data.jobs || []);
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    void loadServerJobs();
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (mergedUrlRef.current) URL.revokeObjectURL(mergedUrlRef.current);
    };
  }, []);

  const toggleSelectFile = (fileName: string) => {
    setSelectedFiles((prev) =>
      prev.includes(fileName)
        ? prev.filter((f) => f !== fileName)
        : [...prev, fileName]
    );
  };

  const handleDeleteProject = async (id: string) => {
    if (!window.confirm('Yakin ingin menghapus proyek animasi ini dari galerimu?')) {
      return;
    }
    setDeletingId(id);
    setGalleryError('');
    try {
      await deleteProject(id);
      onProjectDeleted(id);
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setGalleryError(toSafeString(err?.message ?? err, 'Gagal menghapus proyek.'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadScene = async (scene: ProjectSceneRecord) => {
    try {
      const target = scene.videoPath || scene.videoFileName;
      const { objectUrl, fileName } = await fetchProtectedStudioVideo(target);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = fileName || 'animasi-qiza.mp4';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 5000);
    } catch (err: any) {
      setGalleryError(toSafeString(err?.message ?? err, 'Gagal mengunduh video.'));
    }
  };

  const handlePlayScene = async (scene: ProjectSceneRecord) => {
    setPreviewTitle(
      scene.isMergedEpisode
        ? `Episode Utuh: ${scene.title}`
        : `Adegan #${scene.sceneNumber}: ${scene.title}`
    );
    setIsLoadingPreview(true);
    setGalleryError('');
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);

    try {
      const target = scene.videoPath || scene.videoFileName;
      const { objectUrl } = await fetchProtectedStudioVideo(target);
      previewUrlRef.current = objectUrl;
      setPreviewUrl(objectUrl);
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setGalleryError(toSafeString(err?.message ?? err, 'Gagal memutar klip video ini.'));
      setPreviewTitle('');
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const closePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setPreviewTitle('');
  };

  const handleMergeSelected = async () => {
    if (selectedFiles.length < 2) return;
    setIsMerging(true);
    setMergeError('');
    if (mergedUrlRef.current) {
      URL.revokeObjectURL(mergedUrlRef.current);
      mergedUrlRef.current = null;
    }
    setMergedVideoUrl(null);

    try {
      const mergeRes = await mergeStudioVideos(selectedFiles);
      let finalVideoTarget = mergeRes.videoPath || mergeRes.fileName || '';

      if (!finalVideoTarget && mergeRes.job?.id) {
        let currentJob = mergeRes.job;
        while (
          currentJob.status === 'queued' ||
          currentJob.status === 'processing'
        ) {
          await new Promise((r) => setTimeout(r, 4000));
          const polled = await getStudioJobStatus(currentJob.id);
          currentJob = polled.job;
        }
        if (currentJob.status === 'completed' && currentJob.result?.videoPath) {
          finalVideoTarget = currentJob.result.videoPath;
        } else {
          throw new Error(
            currentJob.error || 'Penggabungan video gagal di server studio.'
          );
        }
      }

      if (!finalVideoTarget) {
        throw new Error('Server tidak mengembalikan alamat video hasil penggabungan.');
      }

      const { objectUrl, fileName } = await fetchProtectedStudioVideo(
        finalVideoTarget
      );
      mergedUrlRef.current = objectUrl;
      setMergedVideoUrl(objectUrl);
      setMergedFileName(fileName || 'film-gabungan-qiza.mp4');
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setMergeError(
        toSafeString(err?.message ?? err, 'Gagal menggabungkan adegan menjadi satu film.')
      );
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Bar */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-amber-100 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-extrabold uppercase tracking-wider text-rose-500 flex items-center gap-1.5">
            <FolderHeart className="w-4 h-4" />
            <span>Galeri Siswa · Neon PostgreSQL</span>
          </span>
          <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900 mt-0.5">
            Karyaku &amp; Gabung Adegan
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 font-medium mt-0.5">
            Centang 2 adegan atau lebih untuk merangkainya menjadi satu film utuh.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="self-start sm:self-auto min-h-[42px] py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Merged Film Output Card */}
      {mergedVideoUrl && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-emerald-300 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
              <Film className="w-5 h-5 text-emerald-600" />
              <span>Film Gabungan Siap Ditonton!</span>
            </h2>
            <a
              href={mergedVideoUrl}
              download={mergedFileName}
              className="min-h-[40px] py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>Unduh Film (.mp4)</span>
            </a>
          </div>
          <video
            src={mergedVideoUrl}
            controls
            playsInline
            className="w-full max-h-[52vh] rounded-2xl bg-black object-contain"
          />
        </div>
      )}

      {/* Server Jobs Status & Recent Renders */}
      {serverJobs.length > 0 && (
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-sky-200/80 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Sedang Diproses / Video Terbaru dari Server
            </h2>
            <button
              type="button"
              onClick={() => void loadServerJobs()}
              className="text-xs font-bold text-sky-700 hover:text-sky-900 cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Cek Status</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {serverJobs.slice(0, 6).map((job) => (
              <div
                key={job.job_id}
                className="p-3 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-xs text-slate-900 truncate">
                      {job.title || job.idea || 'Animasi Studio'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {getStyleDisplayLabel(job.style || undefined)} ·{' '}
                      {job.aspect_ratio === 'portrait' ? '9:16' : '16:9'}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                      job.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : job.status === 'failed'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-sky-100 text-sky-800'
                    }`}
                  >
                    {job.status === 'completed'
                      ? 'Selesai'
                      : job.status === 'failed'
                      ? 'Gagal'
                      : 'Diproses'}
                  </span>
                </div>
                {job.video_url && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        void handlePlayScene({
                          sceneNumber: (job.scene_index ?? 0) + 1,
                          title: job.title || 'Animasi Server',
                          idea: job.idea || '',
                          style: job.style || 'Kartun 3D',
                          voice: '-',
                          mood: '-',
                          duration: 8,
                          aspectRatio: job.aspect_ratio === 'portrait' ? 'portrait' : 'landscape',
                          compiledPrompt: '',
                          videoFileName: job.video_url!.split('/').pop() || `${job.job_id}.mp4`,
                          videoPath: job.video_url!,
                          createdAt: job.created_at
                        })
                      }
                      className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>Putar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleDownloadScene({
                          sceneNumber: (job.scene_index ?? 0) + 1,
                          title: job.title || 'Animasi Server',
                          idea: job.idea || '',
                          style: job.style || 'Kartun 3D',
                          voice: '-',
                          mood: '-',
                          duration: 8,
                          aspectRatio: job.aspect_ratio === 'portrait' ? 'portrait' : 'landscape',
                          compiledPrompt: '',
                          videoFileName: job.video_url!.split('/').pop() || `${job.job_id}.mp4`,
                          videoPath: job.video_url!,
                          createdAt: job.created_at
                        })
                      }
                      className="flex-1 min-h-[34px] px-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-xs font-bold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Unduh MP4</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alerts */}
      {(errorMessage || galleryError || mergeError) && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{errorMessage || galleryError || mergeError}</span>
        </div>
      )}

      {!storageAvailable && !isLoading && (
        <div className="p-5 rounded-3xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-semibold">
          Database PostgreSQL belum dihubungkan (<code>DATABASE_URL</code> belum diatur di server).
        </div>
      )}

      {/* Loading Projects */}
      {isLoading && (
        <div className="bg-white rounded-3xl p-12 border border-slate-200 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-amber-500 mx-auto" />
          <p className="text-sm font-bold text-slate-600">Membuka galeri karyamu...</p>
        </div>
      )}

      {/* Empty State with AssetImage Registry */}
      {!isLoading && projects.length === 0 && (
        <div className="bg-white rounded-3xl p-8 sm:p-12 border-2 border-dashed border-slate-200 text-center space-y-5">
          <div className="w-44 aspect-[16/10] mx-auto rounded-2xl overflow-hidden bg-amber-50/70 border border-amber-100">
            <AssetImage
              src={MEDIA_ASSETS.emptyGallery.src}
              alt={MEDIA_ASSETS.emptyGallery.alt}
              fallback={
                <svg viewBox="0 0 240 150" className="w-full h-full" aria-hidden="true">
                  <rect width="240" height="150" fill="#FFFBEB" />
                  <rect x="44" y="34" width="152" height="86" rx="14" fill="#FDE68A" />
                  <rect x="56" y="46" width="128" height="62" rx="8" fill="#FFFFFF" />
                  <polygon points="110,64 136,77 110,90" fill="#F59E0B" />
                  <circle cx="184" cy="36" r="10" fill="#FB7185" opacity="0.85" />
                </svg>
              }
            />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Belum Ada Karya Animasi Tersimpan
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Buat adegan animasi pertamamu di Wizard 5 Langkah, nanti karyamu otomatis muncul di sini!
            </p>
          </div>
          <button
            type="button"
            onClick={onStartNewProject}
            className="min-h-[46px] py-3 px-6 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Buat Animasi Pertamaku</span>
          </button>
        </div>
      )}

      {/* Fluid Gallery Grid */}
      {!isLoading && projects.length > 0 && (
        <div className="space-y-6">
          {projects.map((proj) => {
            const allScenes = Array.isArray(proj.scenes) ? proj.scenes : [];
            const mergedEpisode = allScenes.find((s) => s.isMergedEpisode);
            const clipScenes = allScenes.filter((s) => !s.isMergedEpisode);
            const isEpisodeProject = Boolean(
              mergedEpisode || allScenes.some((s) => s.isEpisodeClip)
            );
            const episodeSceneCount =
              mergedEpisode?.episodeSceneCount || clipScenes.length || allScenes.length;

            return (
              <div
                key={proj.id}
                className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-slate-200/80 shadow-xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900 truncate">
                        {proj.title}
                      </h3>
                      {isEpisodeProject && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold uppercase tracking-wide shrink-0">
                          <Layers className="w-3 h-3" />
                          <span>EPISODE · {episodeSceneCount} ADEGAN</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold">
                      <span>
                        {isEpisodeProject
                          ? `${episodeSceneCount} Adegan · ${mergedEpisode?.duration ? `${mergedEpisode.duration}s` : 'Episode'}`
                          : `${clipScenes.length} Adegan`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(proj.updated_at).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {mergedEpisode && (
                      <button
                        type="button"
                        onClick={() => handlePlayScene(mergedEpisode)}
                        className="min-h-[40px] py-2 px-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-500 hover:from-indigo-700 hover:to-emerald-600 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Putar Episode Utuh</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onContinueProject(proj)}
                      className="min-h-[40px] py-2 px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Tambah Adegan</span>
                    </button>

                    <button
                      type="button"
                      disabled={deletingId === proj.id}
                      onClick={() => handleDeleteProject(proj.id)}
                      className="min-h-[40px] py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title="Hapus proyek ini"
                    >
                      {deletingId === proj.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">Hapus</span>
                    </button>
                  </div>
                </div>

                {/* Responsive Scene Cards Grid: 1 -> 2 -> 3 -> 4 columns */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                  {clipScenes.map((sc) => {
                    const isChecked = selectedFiles.includes(sc.videoFileName);
                    return (
                      <div
                        key={`${proj.id}-${sc.sceneNumber}-${sc.videoFileName}`}
                        className={`p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-3 ${
                          isChecked
                            ? 'border-amber-400 bg-amber-50/60'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[11px] font-extrabold text-amber-700 uppercase">
                              Adegan #{sc.sceneNumber}
                              {sc.actLabel ? ` · ${sc.actLabel}` : ''}
                            </span>
                            <h4 className="font-bold text-sm text-slate-900 truncate">
                              {sc.title}
                            </h4>
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {sc.duration}s · {sc.aspectRatio} · {getStyleDisplayLabel(sc.style)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleSelectFile(sc.videoFileName)}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-amber-600 hover:text-amber-700 cursor-pointer shrink-0"
                            title="Pilih adegan untuk digabung"
                            aria-label={`Pilih adegan ${sc.sceneNumber}`}
                          >
                            {isChecked ? (
                              <CheckSquare className="w-5 h-5" />
                            ) : (
                              <Square className="w-5 h-5 text-slate-400" />
                            )}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handlePlayScene(sc)}
                          className="w-full min-h-[40px] py-2 px-3 rounded-xl bg-white border border-slate-200 hover:border-amber-400 text-slate-800 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 text-amber-500 fill-current" />
                          <span>Putar Video</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Adaptive Floating Merge Action Bar (when >= 2 scenes selected) */}
      {selectedFiles.length >= 2 && (
        <div className="fixed bottom-[calc(64px+env(safe-area-inset-bottom))] md:bottom-6 inset-x-4 md:inset-x-auto md:left-1/2 md:-translate-x-1/2 z-30 bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-2xl border border-slate-700 flex items-center justify-between gap-4 md:min-w-[460px]">
          <div className="text-xs font-bold">
            <span className="text-amber-300 font-extrabold tabular-nums">
              {selectedFiles.length} adegan
            </span>{' '}
            siap digabung
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedFiles([])}
              className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
            >
              Reset
            </button>
            <button
              type="button"
              disabled={isMerging}
              onClick={handleMergeSelected}
              className="min-h-[40px] py-2 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isMerging ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menggabungkan...</span>
                </>
              ) : (
                <>
                  <Layers className="w-4 h-4" />
                  <span>Gabungkan Adegan Jadi 1 Film</span>
                  <span className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/20 text-[10px]">
                    <Coins className="w-2.5 h-2.5" />
                    {formatCreditBadge(CREDIT_COSTS.MERGE_SCENES)}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Video Player Modal */}
      {(previewTitle || isLoadingPreview) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {previewTitle || 'Memuat Video...'}
              </h3>
              <button
                type="button"
                onClick={closePreview}
                className="min-w-[36px] min-h-[36px] rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-black max-h-[55vh] aspect-video flex items-center justify-center overflow-hidden">
              {isLoadingPreview && (
                <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
              )}
              {!isLoadingPreview && previewUrl && (
                <video
                  src={previewUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full max-h-[55vh] object-contain"
                />
              )}
            </div>

            {previewUrl && (
              <div className="flex justify-end">
                <a
                  href={previewUrl}
                  download={`${previewTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.mp4`}
                  className="min-h-[40px] py-2 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Unduh (.mp4)</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
