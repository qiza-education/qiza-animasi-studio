/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STEP 5: SUTRADARA AI, RENDER & HASIL (ADAPTIVE 2-COLUMN)
 * File: src/components/wizard/Step5DirectorRender.tsx
 */

import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Coins,
  Download,
  Film,
  Loader2,
  Music,
  Palette,
  Play,
  PlusCircle,
  RefreshCw,
  Rocket,
  Save,
  ShieldAlert,
  Square,
  Wand2
} from 'lucide-react';
import {
  CREDIT_COSTS,
  formatCreditBadge,
  formatStudentBalance,
  getRenderVideoCreditCost
} from '../../config/credits';
import { getStyleDisplayLabel } from '../../config/mediaAssets';
import {
  cancelStudioJob,
  createStudioJob,
  enhanceStudioPrompt,
  fetchCreditBalance,
  fetchProtectedStudioVideo,
  getStudioJobStatus,
  saveProject,
  SessionExpiredError,
  toSafeString
} from '../../services/studioApi';
import {
  AnimationProject,
  CharacterBible,
  EpisodeSceneCount,
  PersistedStudioJob,
  ProductionMode,
  ProjectSceneRecord,
  Storyboard,
  StoryDna,
  StudioJob,
  VideoAspectRatio,
  VideoDuration
} from '../../types';
import { playCelebrationFanfare } from '../../utils/audioSynthesizer';
import {
  AUDIO_MODE_LABELS,
  GENRE_MOOD_LABELS,
  MUSIC_DIRECTION_LABELS,
  STORY_ARC_LABELS
} from '../../utils/storyDna';
import { EpisodeDirectorRender } from './EpisodeDirectorRender';
import { formatBibleSummary } from './Step1Idea';

interface Step5DirectorRenderProps {
  productionMode: ProductionMode;
  episodeSceneCount: EpisodeSceneCount;
  idea: string;
  style: string;
  facelessCharacter?: boolean;
  voice: string;
  noMusic?: boolean;
  mood: string;
  storyDna?: StoryDna;
  onRerollStoryDna?: () => StoryDna;
  studentCredits?: number;
  isUnlimitedCredits?: boolean;
  onCreditsChange?: (nextBalance: number) => void;
  duration: VideoDuration;
  aspectRatio: VideoAspectRatio;
  sceneNumber: number;
  previousCharacterBible: CharacterBible;
  activeProjectId?: string;
  activeProjectTitle: string;
  existingScenes: ProjectSceneRecord[];
  totalCreditsSpent: number;
  resumedJob?: PersistedStudioJob | null;
  onBackToStep: (step: 1 | 4) => void;
  onProjectSaved: (project: AnimationProject) => void;
  onContinueNextScene: (nextBible: CharacterBible) => void;
  onSessionExpired: (message: string) => void;
}

function slugifyMp4(title?: string): string {
  const base = (title || 'animasi-qiza')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'animasi-qiza'}.mp4`;
}

export const Step5DirectorRender: React.FC<Step5DirectorRenderProps> = ({
  productionMode,
  episodeSceneCount,
  idea,
  style,
  facelessCharacter = false,
  voice,
  noMusic = false,
  mood,
  storyDna,
  onRerollStoryDna,
  studentCredits,
  isUnlimitedCredits = false,
  onCreditsChange,
  duration,
  aspectRatio,
  sceneNumber,
  previousCharacterBible,
  activeProjectId,
  activeProjectTitle,
  existingScenes,
  totalCreditsSpent,
  resumedJob,
  onBackToStep,
  onProjectSaved,
  onContinueNextScene,
  onSessionExpired
}) => {
  if (productionMode === 'episode') {
    return (
      <EpisodeDirectorRender
        idea={idea}
        style={style}
        facelessCharacter={facelessCharacter}
        voice={voice}
        noMusic={noMusic}
        mood={mood}
        storyDna={storyDna}
        onRerollStoryDna={onRerollStoryDna}
        studentCredits={studentCredits}
        isUnlimitedCredits={isUnlimitedCredits}
        onCreditsChange={onCreditsChange}
        duration={duration}
        aspectRatio={aspectRatio}
        episodeSceneCount={episodeSceneCount}
        previousCharacterBible={previousCharacterBible}
        activeProjectId={activeProjectId}
        activeProjectTitle={activeProjectTitle}
        totalCreditsSpent={totalCreditsSpent}
        onBackToStep={onBackToStep}
        onProjectSaved={onProjectSaved}
        onStartNewEpisode={() => onContinueNextScene(null)}
        onSessionExpired={onSessionExpired}
      />
    );
  }
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState('');
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null);
  const [recommendedModel, setRecommendedModel] = useState('');
  const [compiledPrompt, setCompiledPrompt] = useState('');

  // Accordion prompt: tertutup default di mobile (< 768px), terbuka di desktop
  const [isPromptOpen, setIsPromptOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  const [isStartingJob, setIsStartingJob] = useState(false);
  const [job, setJob] = useState<StudioJob | null>(() =>
    resumedJob
      ? {
          id: resumedJob.job_id,
          status: resumedJob.status,
          progress: resumedJob.status === 'processing' ? 40 : 10,
          result: resumedJob.video_url ? { videoPath: resumedJob.video_url } : undefined
        }
      : null
  );
  const [jobError, setJobError] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [isFetchingVideo, setIsFetchingVideo] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [videoObjectUrl, setVideoObjectUrl] = useState<string | null>(null);
  const [savedVideoFileName, setSavedVideoFileName] = useState('');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState('');

  const activeBlobUrlRef = useRef<string | null>(null);
  const hasAutoEnhancedRef = useRef(false);
  const hasPersistedCurrentJobRef = useRef<string | null>(null);

  const revokeCurrentBlob = () => {
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokeCurrentBlob();
    };
  }, []);

  const runEnhanceStoryboard = async (useReroll = false) => {
    setIsEnhancing(true);
    setEnhanceError('');
    setJob(null);
    setJobError('');
    setVideoError('');
    setSaveStatus('idle');
    setSaveError('');
    revokeCurrentBlob();
    setVideoObjectUrl(null);

    const activeDna = useReroll && onRerollStoryDna ? onRerollStoryDna() : storyDna;

    try {
      const data = await enhanceStudioPrompt({
        idea: idea.trim(),
        style,
        voice,
        mood,
        duration,
        aspectRatio,
        previousCharacterBible,
        mode: 'single',
        facelessCharacter,
        noMusic,
        story_dna: activeDna
      });

      const fallbackModel = `veo-3.1-lite-8s-${aspectRatio}`;
      const normalizedModel = (toSafeString(data.recommendedModel).trim() || fallbackModel)
        .replace(/veo-3\.1-fast/g, 'veo-3.1-lite')
        .replace(/-[46]s-/g, '-8s-');
      setStoryboard(data.storyboard);
      setRecommendedModel(normalizedModel);
      setCompiledPrompt(toSafeString(data.storyboard?.compiled_veo_prompt));
      void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      const refSuffix = err?.refId ? ` (Kode: ${err.refId})` : '';
      setEnhanceError(
        `${toSafeString(err?.message ?? err, 'Gagal menyusun storyboard dengan Sutradara AI.')}${refSuffix}`
      );
      void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
    } finally {
      setIsEnhancing(false);
    }
  };

  useEffect(() => {
    if (!hasAutoEnhancedRef.current) {
      hasAutoEnhancedRef.current = true;
      void runEnhanceStoryboard();
    }
  }, []);

  // Polling antrean render tiap 4 detik
  useEffect(() => {
    if (
      !job?.id ||
      (job.status !== 'queued' && job.status !== 'processing')
    ) {
      return;
    }

    let disposed = false;
    let timerId: number | null = null;

    const poll = async () => {
      try {
        const res = await getStudioJobStatus(job.id);
        if (disposed) return;

        const nextJob = res.job;
        setJob(nextJob);

        if (nextJob.status === 'queued' || nextJob.status === 'processing') {
          timerId = window.setTimeout(poll, 4000);
        } else if (nextJob.status === 'failed') {
          if (typeof nextJob.balanceAfter === 'number') {
            onCreditsChange?.(nextJob.balanceAfter);
          } else {
            void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
          }
          const refSuffix = nextJob.refId ? ` (Kode: ${nextJob.refId})` : '';
          setJobError(
            `${toSafeString(nextJob.error, 'Video gagal diproses oleh server render.')}${refSuffix}`
          );
        }
      } catch (err: any) {
        if (disposed) return;
        if (err instanceof SessionExpiredError) {
          onSessionExpired(err.message);
          return;
        }
        setJobError(
          toSafeString(err?.message ?? err, 'Sedang mencoba menyambung ulang ke antrean...')
        );
        timerId = window.setTimeout(poll, 4000);
      }
    };

    timerId = window.setTimeout(poll, 4000);

    return () => {
      disposed = true;
      if (timerId !== null) {
        clearTimeout(timerId);
      }
    };
  }, [job?.id, job?.status]);

  useEffect(() => {
    if (!job || (job.status !== 'queued' && job.status !== 'processing')) {
      return;
    }
    const interval = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [job?.status]);

  const loadProtectedVideoAndSave = async (completedJob: StudioJob) => {
    const videoPath = completedJob.result?.videoPath;
    if (!videoPath) {
      setVideoError('Lokasi video hasil render tidak ditemukan dari server.');
      return;
    }

    setIsFetchingVideo(true);
    setVideoError('');

    const controller = new AbortController();
    try {
      const { objectUrl, fileName } = await fetchProtectedStudioVideo(
        videoPath,
        controller.signal
      );
      revokeCurrentBlob();
      activeBlobUrlRef.current = objectUrl;
      setVideoObjectUrl(objectUrl);
      setSavedVideoFileName(fileName);

      playCelebrationFanfare();
      confetti({
        particleCount: 110,
        spread: 80,
        origin: { y: 0.65 },
        colors: ['#f59e0b', '#ec4899', '#0ea5e9', '#10b981']
      });

      if (hasPersistedCurrentJobRef.current !== completedJob.id) {
        hasPersistedCurrentJobRef.current = completedJob.id;
        await persistProjectScene(fileName, videoPath);
      }
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      if (err?.name !== 'AbortError') {
        setVideoError(
          toSafeString(err?.message ?? err, 'Gagal memuat video dari server.')
        );
      }
    } finally {
      setIsFetchingVideo(false);
    }
  };

  const persistProjectScene = async (fileName: string, videoPath: string) => {
    setSaveStatus('saving');
    setSaveError('');

    const sceneRecord: ProjectSceneRecord = {
      sceneNumber,
      title: storyboard?.title || `Adegan ${sceneNumber}`,
      idea: idea.trim(),
      style,
      voice,
      mood,
      duration,
      aspectRatio,
      compiledPrompt: compiledPrompt.trim(),
      videoFileName: fileName,
      videoPath,
      createdAt: new Date().toISOString()
    };

    const updatedScenes = [
      ...existingScenes.filter((s) => s.sceneNumber !== sceneNumber),
      sceneRecord
    ].sort((a, b) => a.sceneNumber - b.sceneNumber);

    const nextBible =
      storyboard?.character_bible ?? previousCharacterBible ?? null;
    const serializedBible =
      nextBible === null
        ? null
        : typeof nextBible === 'string'
        ? nextBible
        : JSON.stringify(nextBible);

    const creditsAdded =
      CREDIT_COSTS.ENHANCE_STORYBOARD + getRenderVideoCreditCost(duration);

    try {
      const { project } = await saveProject({
        id: activeProjectId,
        title:
          activeProjectTitle ||
          storyboard?.title ||
          `Karya Animasi (${new Date().toLocaleDateString('id-ID')})`,
        character_bible: serializedBible,
        scenes: updatedScenes,
        credits_spent: totalCreditsSpent + creditsAdded
      });
      setSaveStatus('saved');
      onProjectSaved(project);
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setSaveStatus('error');
      setSaveError(
        toSafeString(
          err?.message ?? err,
          'Video berhasil dibuat, tetapi gagal disimpan ke galeri database.'
        )
      );
    }
  };

  useEffect(() => {
    if (
      job?.status === 'completed' &&
      job.result?.videoPath &&
      !videoObjectUrl &&
      !isFetchingVideo &&
      !videoError
    ) {
      void loadProtectedVideoAndSave(job);
    }
  }, [job?.id, job?.status, job?.result?.videoPath]);

  const handleStartRender = async () => {
    const promptToSend = compiledPrompt.trim();
    if (!promptToSend) {
      setJobError('Prompt video tidak boleh kosong!');
      return;
    }

    setIsStartingJob(true);
    setJobError('');
    setElapsedSeconds(0);
    setVideoError('');
    revokeCurrentBlob();
    setVideoObjectUrl(null);
    hasPersistedCurrentJobRef.current = null;

    try {
      const modelToSend = (
        toSafeString(recommendedModel).trim() ||
        `veo-3.1-lite-8s-${aspectRatio}`
      )
        .replace(/veo-3\.1-fast/g, 'veo-3.1-lite')
        .replace(/-[46]s-/g, '-8s-');
      const { job: createdJob } = await createStudioJob(
        promptToSend,
        modelToSend,
        {
          projectId: activeProjectId,
          jobType: 'single',
          idea,
          title: storyboard?.title || activeProjectTitle || idea.slice(0, 60),
          style,
          aspectRatio
        }
      );
      if (typeof createdJob.balanceAfter === 'number') {
        onCreditsChange?.(createdJob.balanceAfter);
      } else {
        void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
      }
      setJob(createdJob);
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      const refSuffix = err?.refId ? ` (Kode: ${err.refId})` : '';
      setJobError(`${toSafeString(err?.message ?? err, 'Gagal memulai render video.')}${refSuffix}`);
      void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
    } finally {
      setIsStartingJob(false);
    }
  };

  const handleCancelRender = async () => {
    if (!job?.id) return;
    setIsCancelling(true);
    try {
      await cancelStudioJob(job.id);
      setJob({ ...job, status: 'cancelled' });
      setJobError(
        'Proses pembuatan video dibatalkan. Kamu bisa mengubah naskah lalu mencoba lagi.'
      );
    } catch (err: any) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setJobError(toSafeString(err?.message ?? err, 'Gagal membatalkan antrean video.'));
    } finally {
      setIsCancelling(false);
    }
  };

  const renderCreditCost = getRenderVideoCreditCost(duration);
  const hasInsufficientCredits =
    !isUnlimitedCredits && typeof studentCredits === 'number' && studentCredits < renderCreditCost;
  const isRenderingActive =
    job !== null && (job.status === 'queued' || job.status === 'processing');

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Loading State: Sutradara AI */}
      {isEnhancing && (
        <div className="bg-white rounded-3xl p-8 sm:p-12 border-2 border-amber-200 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-amber-100 text-amber-600 mx-auto flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Sutradara AI Sedang Menulis Storyboard...
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            Menggabungkan idemu dengan gaya <strong>{getStyleDisplayLabel(style)}</strong>, suara{' '}
            <strong>{voice}</strong>, dan format{' '}
            <strong>{aspectRatio === 'landscape' ? '16:9' : '9:16'}</strong>.
          </p>
        </div>
      )}

      {/* Error State: Enhance */}
      {!isEnhancing && enhanceError && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-rose-200 shadow-sm space-y-4">
          <div className="flex items-start gap-3 text-rose-800">
            <AlertCircle className="w-6 h-6 shrink-0 text-rose-600 mt-0.5" />
            <div>
              <h3 className="font-display text-lg font-bold">
                Ups, Sutradara AI Belum Bisa Dihubungi
              </h3>
              <p className="text-sm font-medium mt-1">{enhanceError}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onBackToStep(4)}
              className="min-h-[44px] py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <button
              type="button"
              onClick={() => runEnhanceStoryboard(true)}
              className="min-h-[44px] py-2.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Coba Susun Ulang Storyboard</span>
            </button>
          </div>
        </div>
      )}

      {/* Safety Guardrail Block */}
      {!isEnhancing && storyboard && storyboard.safety_passed === false && (
        <div
          role="alert"
          className="bg-amber-50 rounded-3xl p-6 sm:p-8 border-2 border-amber-300 shadow-sm space-y-5"
        >
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-400 text-slate-900 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-amber-950">
                Yuk, Ubah Ide Cerita Jadi Lebih Ramah Anak!
              </h2>
              <p className="text-sm font-bold text-amber-900 leading-relaxed">
                {storyboard.safety_reason ||
                  'Cerita ini mengandung bagian yang belum cocok untuk film animasi anak-anak. Mari ganti menjadi petualangan yang ceria dan aman!'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onBackToStep(1)}
            className="min-h-[44px] py-3 px-6 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Perbaiki Ide Cerita di Langkah 1</span>
          </button>
        </div>
      )}

      {/* Adaptive 2-Column Layout: Panggung Video (7 cols) + Storyboard & Prompt (5 cols) */}
      {!isEnhancing && storyboard && storyboard.safety_passed && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* KOLOM UTAMA (lg:col-span-7): Panggung Video & Kontrol Render/Unduh */}
          <div className="lg:col-span-7 space-y-5">
            {/* Case A: Video Selesai */}
            {job?.status === 'completed' && (
              <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-emerald-200 shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Video Adegan #{sceneNumber} Siap!</span>
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                      {storyboard.title || `Adegan ${sceneNumber}`}
                    </h2>
                  </div>
                  <span className="text-xs font-bold text-slate-500">
                    {duration} Detik · {aspectRatio === 'landscape' ? '16:9' : '9:16'}
                  </span>
                </div>

                {/* Video Stage bounded to max-h-[52vh] on mobile so controls stay visible */}
                <div className="w-full rounded-2xl sm:rounded-3xl overflow-hidden bg-slate-950 border-4 border-slate-900 shadow-lg flex items-center justify-center max-h-[52vh] lg:max-h-[60vh]">
                  {isFetchingVideo && (
                    <div className="text-center text-white p-8 space-y-3">
                      <Loader2 className="w-10 h-10 animate-spin text-amber-400 mx-auto" />
                      <p className="text-sm font-bold">
                        Mengambil video aman dari studio...
                      </p>
                    </div>
                  )}

                  {!isFetchingVideo && videoError && (
                    <div className="text-center text-rose-300 p-6 space-y-3">
                      <AlertCircle className="w-9 h-9 mx-auto text-rose-400" />
                      <p className="text-sm font-bold">{videoError}</p>
                      <button
                        type="button"
                        onClick={() => loadProtectedVideoAndSave(job)}
                        className="px-4 py-2 rounded-xl bg-amber-500 text-slate-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Muat Video Ulang</span>
                      </button>
                    </div>
                  )}

                  {!isFetchingVideo && !videoError && videoObjectUrl && (
                    <video
                      src={videoObjectUrl}
                      controls
                      playsInline
                      className="w-full max-h-[50vh] lg:max-h-[58vh] object-contain bg-black"
                    />
                  )}
                </div>

                {/* PostgreSQL Auto-Save Banner */}
                {saveStatus === 'saving' && (
                  <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-600 shrink-0" />
                    <span>Menyimpan karya ke galeri PostgreSQL...</span>
                  </div>
                )}
                {saveStatus === 'saved' && (
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
                    <Save className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Tersimpan otomatis di tab Karyaku!</span>
                  </div>
                )}
                {saveStatus === 'error' && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold space-y-1.5">
                    <p>{saveError}</p>
                    {savedVideoFileName && job.result?.videoPath && (
                      <button
                        type="button"
                        onClick={() =>
                          persistProjectScene(savedVideoFileName, job.result!.videoPath)
                        }
                        className="underline font-extrabold cursor-pointer"
                      >
                        Coba Simpan Lagi
                      </button>
                    )}
                  </div>
                )}

                {/* Primary Download & Continue Actions */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {videoObjectUrl && (
                    <a
                      href={videoObjectUrl}
                      download={slugifyMp4(
                        `${storyboard.title || 'animasi'}-adegan-${sceneNumber}`
                      )}
                      className="min-h-[46px] py-3 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all"
                    >
                      <Download className="w-4 h-4" />
                      <span>Unduh Video (.mp4)</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onContinueNextScene(
                        storyboard.character_bible ?? previousCharacterBible
                      )
                    }
                    className="min-h-[46px] py-3 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>Lanjutkan Adegan Berikutnya</span>
                  </button>
                </div>
              </div>
            )}

            {/* Case B: Sedang Antre / Render */}
            {isRenderingActive && job && (
              <div className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-amber-300 shadow-sm text-center space-y-5">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-gradient-to-tr from-amber-400 to-rose-500 mx-auto flex items-center justify-center text-white shadow-lg shadow-amber-500/20">
                  <Rocket className="w-8 h-8 sm:w-10 sm:h-10 animate-bounce" />
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                    {job.status === 'queued'
                      ? 'Menunggu Antrean Studio Video...'
                      : 'AI Sedang Membuat Video Animasimu...'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium">
                    Kemajuan diperiksa otomatis setiap 4 detik. Tunggu sebentar ya!
                  </p>
                </div>

                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 font-bold block">Status</span>
                    <span className="font-extrabold text-slate-800 uppercase">
                      {job.status}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block">ID Render</span>
                    <span className="font-mono font-bold text-slate-700 truncate block">
                      {job.id}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block">Waktu</span>
                    <span className="font-extrabold text-slate-800 tabular-nums">
                      {elapsedSeconds} detik
                    </span>
                  </div>
                </div>

                {typeof job.progress === 'number' && (
                  <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden border border-slate-200">
                    <div
                      className="bg-amber-500 h-full transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(5, job.progress))}%` }}
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCancelRender}
                  disabled={isCancelling}
                  className="min-h-[44px] py-3 px-6 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-extrabold text-sm inline-flex items-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
                >
                  {isCancelling ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Membatalkan...</span>
                    </>
                  ) : (
                    <>
                      <Square className="w-4 h-4 fill-current" />
                      <span>Batalkan</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Case C: Siap Render */}
            {!isRenderingActive && job?.status !== 'completed' && (
              <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-slate-200/80 shadow-sm space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Panggung Siap Render</span>
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                      {storyboard.title || `Adegan #${sceneNumber}`}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => runEnhanceStoryboard(true)}
                    disabled={isStartingJob}
                    className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-amber-600" />
                    <span className="hidden sm:inline">Susun Ulang</span>
                    <span className="tabular-nums">
                      ({formatCreditBadge(CREDIT_COSTS.ENHANCE_STORYBOARD)})
                    </span>
                  </button>
                </div>

                {/* Stage Preview */}
                <div className="rounded-2xl bg-slate-950 p-6 flex flex-col items-center justify-center min-h-[210px] sm:min-h-[260px] text-center gap-3 border-4 border-slate-900">
                  <div
                    className={`rounded-2xl bg-gradient-to-br from-amber-400/20 to-rose-500/20 border-2 border-dashed border-amber-300/60 flex flex-col items-center justify-center gap-2 p-4 ${
                      aspectRatio === 'landscape'
                        ? 'w-56 aspect-video'
                        : 'h-40 aspect-[9/16]'
                    }`}
                  >
                    <Film className="w-8 h-8 text-amber-300" />
                    <span className="text-xs font-extrabold text-white">
                      {aspectRatio === 'landscape' ? '16:9' : '9:16'} · {duration} Detik
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 max-w-sm">
                    Periksa storyboard di sebelah kanan, lalu tekan tombol hijau di bawah untuk mulai membuat videonya!
                  </p>
                </div>

                {jobError && (
                  <div
                    role="alert"
                    className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{jobError}</span>
                  </div>
                )}

                {(typeof studentCredits === 'number' || isUnlimitedCredits) && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                      hasInsufficientCredits
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>
                        Saldo Kamu:{' '}
                        <strong className="tabular-nums">
                          {formatStudentBalance(studentCredits ?? 0, isUnlimitedCredits)}
                        </strong>
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {isUnlimitedCredits
                        ? 'Mode Unlimited · Bebas Render'
                        : hasInsufficientCredits
                        ? `Token belum cukup (butuh ${renderCreditCost} Kredit)`
                        : `Biaya Render: ${formatCreditBadge(renderCreditCost)}`}
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onBackToStep(4)}
                    disabled={isStartingJob}
                    className="w-full sm:w-auto min-h-[44px] py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Kembali</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleStartRender}
                    disabled={isStartingJob || hasInsufficientCredits}
                    className="w-full sm:w-auto min-h-[48px] py-3.5 px-7 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    {isStartingJob ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Mengirim ke Studio Render...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-5 h-5 fill-current" />
                        <span>Buat Video Animasi</span>
                        <span className="ml-1 px-2 py-0.5 rounded-lg bg-white/20 text-[11px] font-extrabold inline-flex items-center gap-1 tabular-nums">
                          <Coins className="w-3 h-3" />
                          {formatCreditBadge(renderCreditCost)}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* KOLOM SEKUNDER (lg:col-span-5): Detail Storyboard & Prompt Accordion */}
          <div className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-6 border-2 border-slate-200/80 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Detail Storyboard
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-extrabold uppercase tracking-wider">
                  Klip Tunggal
                </span>
                {facelessCharacter && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold uppercase tracking-wider">
                    Tanpa Mata (Islami)
                  </span>
                )}
                {noMusic && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold uppercase tracking-wider">
                    Tanpa Musik (Islami)
                  </span>
                )}
              </div>
              {recommendedModel && (
                <span className="text-[11px] font-bold text-slate-500 truncate max-w-[180px]">
                  {recommendedModel}
                </span>
              )}
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 space-y-1">
                <div className="text-[11px] font-extrabold text-sky-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5" />
                  <span>Gaya &amp; Pencahayaan</span>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                  {storyboard.visual_style || style}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="text-[11px] font-extrabold text-indigo-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" />
                    <span>Kamera</span>
                  </div>
                  {(storyboard.pacing || storyboard.emotion_shift) && (
                    <div className="flex flex-wrap items-center gap-1">
                      {storyboard.pacing && (
                        <span className="px-2 py-0.5 rounded-md bg-white text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                          Pacing: {storyboard.pacing}
                        </span>
                      )}
                      {storyboard.emotion_shift && (
                        <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200 text-[10px] font-bold">
                          {storyboard.emotion_shift}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                  {storyboard.camera_shot || storyboard.camera || '-'}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
                <div className="text-[11px] font-extrabold text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Clapperboard className="w-3.5 h-3.5" />
                  <span>Aksi Adegan</span>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                  {storyboard.action || '-'}
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                <div className="text-[11px] font-extrabold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Music className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Dialog &amp; Suara</span>
                </div>
                {storyboard.story_dna && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                      {GENRE_MOOD_LABELS[storyboard.story_dna.genre_mood]}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                      {STORY_ARC_LABELS[storyboard.story_dna.story_arc]}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                      {AUDIO_MODE_LABELS[storyboard.story_dna.audio_mode]}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold">
                      {MUSIC_DIRECTION_LABELS[storyboard.story_dna.music_direction]}
                    </span>
                  </div>
                )}

                <div className="space-y-1 text-xs">
                  <p>
                    <strong className="text-emerald-800">Suara:</strong>{' '}
                    <span className="text-slate-800 font-medium">
                      {storyboard.audio?.voice_type || voice}
                    </span>
                  </p>
                  <p>
                    <strong className="text-emerald-800">Dialog / VO:</strong>{' '}
                    <span className="text-slate-800 font-medium">
                      {storyboard.dialogue_or_vo !== undefined
                        ? storyboard.dialogue_or_vo || '(Tanpa dialog)'
                        : storyboard.audio?.dialogue || '-'}
                    </span>
                  </p>
                  <p>
                    <strong className="text-emerald-800">SFX &amp; Ambience:</strong>{' '}
                    <span className="text-slate-800 font-medium">
                      {storyboard.sfx_ambience || storyboard.audio?.sfx_and_music || '-'}
                    </span>
                  </p>
                  {storyboard.music_cue && (
                    <p>
                      <strong className="text-emerald-800">Music Cue:</strong>{' '}
                      <span className="text-slate-800 font-medium">{storyboard.music_cue}</span>
                    </p>
                  )}
                </div>
              </div>

              {storyboard.character_bible && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  <span className="font-extrabold text-slate-700 uppercase tracking-wider block mb-1">
                    Panduan Karakter
                  </span>
                  <p className="leading-relaxed">
                    {formatBibleSummary(storyboard.character_bible)}
                  </p>
                </div>
              )}
            </div>

            {/* Accordion Prompt Sutradara (Tertutup default di mobile) */}
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsPromptOpen((o) => !o)}
                className="w-full py-2.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-extrabold flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span>Prompt Final untuk AI (Veo 3.1 Lite)</span>
                {isPromptOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {isPromptOpen && (
                <div className="mt-2.5 space-y-1.5">
                  <textarea
                    id="veo-prompt-editor"
                    rows={4}
                    value={compiledPrompt}
                    onChange={(e) => {
                      setCompiledPrompt(e.target.value);
                      setJobError('');
                    }}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border-2 border-slate-200 focus:border-amber-400 focus:bg-white text-xs sm:text-sm font-semibold text-slate-800 outline-none leading-relaxed"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
