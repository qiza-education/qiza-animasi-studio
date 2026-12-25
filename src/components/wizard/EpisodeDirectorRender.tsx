/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - STEP 5 EPISODE MODE (SEQUENTIAL RENDER + AUTO-MERGE)
 * File: src/components/wizard/EpisodeDirectorRender.tsx
 */

import React, { useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Clock,
  Coins,
  Download,
  Film,
  Layers,
  Loader2,
  Play,
  PlusCircle,
  RefreshCw,
  Rocket,
  Save,
  ShieldAlert,
  Wand2
} from 'lucide-react';
import {
  formatCreditBadge,
  formatStudentBalance,
  getEpisodeEstimatedCredits,
  getRenderVideoCreditCost
} from '../../config/credits';
import { getStyleDisplayLabel } from '../../config/mediaAssets';
import {
  createStudioJob,
  enhanceEpisodeStoryboard,
  extractVideoFileName,
  fetchCreditBalance,
  fetchProtectedStudioVideo,
  getStudioJobStatus,
  mergeStudioVideos,
  saveProject,
  SessionExpiredError,
  toSafeString
} from '../../services/studioApi';
import {
  AnimationProject,
  CharacterBible,
  EpisodeSceneCount,
  ProjectSceneRecord,
  Storyboard,
  StoryDna,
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
import { formatBibleSummary } from './Step1Idea';

interface EpisodeDirectorRenderProps {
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
  episodeSceneCount: EpisodeSceneCount;
  previousCharacterBible: CharacterBible;
  activeProjectId?: string;
  activeProjectTitle: string;
  totalCreditsSpent: number;
  onBackToStep: (step: 1 | 4) => void;
  onProjectSaved: (project: AnimationProject) => void;
  onStartNewEpisode: () => void;
  onSessionExpired: (message: string) => void;
}

type SceneRenderStatus = 'waiting' | 'queued' | 'processing' | 'completed' | 'failed';
type PipelineStage = 'idle' | 'rendering' | 'merging' | 'completed' | 'error';

interface EpisodeSceneItem {
  sceneNumber: number;
  actLabel: string;
  shotType?: string;
  isContinuousFraming?: boolean;
  pacing?: string;
  camera_shot?: string;
  emotion_shift?: string;
  storyboard: Storyboard;
  recommendedModel: string;
  compiledPrompt: string;
  status: SceneRenderStatus;
  progress?: number;
  jobId?: string;
  videoPath?: string;
  videoFileName?: string;
  previewObjectUrl?: string;
  error?: string;
}

function slugifyMp4(title?: string): string {
  const base = (title || 'episode-qiza')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'episode-qiza'}.mp4`;
}

export const EpisodeDirectorRender: React.FC<EpisodeDirectorRenderProps> = ({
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
  episodeSceneCount,
  previousCharacterBible,
  activeProjectId,
  activeProjectTitle,
  totalCreditsSpent,
  onBackToStep,
  onProjectSaved,
  onStartNewEpisode,
  onSessionExpired
}) => {
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState('');
  const [safetyBlockedReason, setSafetyBlockedReason] = useState('');

  const [episodeTitle, setEpisodeTitle] = useState('Episode Animasi');
  const [resolvedDna, setResolvedDna] = useState<StoryDna | undefined>(storyDna);
  const [episodeSeed, setEpisodeSeed] = useState<number>(() =>
    Math.floor(100000 + Math.random() * 900000)
  );
  const [characterBible, setCharacterBible] = useState<CharacterBible>(previousCharacterBible);
  const [worldSetting, setWorldSetting] = useState('');
  const [scenes, setScenes] = useState<EpisodeSceneItem[]>([]);
  const [openPromptMap, setOpenPromptMap] = useState<Record<number, boolean>>({});

  const [pipelineStage, setPipelineStage] = useState<PipelineStage>('idle');
  const [activeSceneIndex, setActiveSceneIndex] = useState<number | null>(null);
  const [pipelineError, setPipelineError] = useState('');

  const [mergedObjectUrl, setMergedObjectUrl] = useState<string | null>(null);
  const [mergedFileName, setMergedFileName] = useState('');
  const [mergedVideoPath, setMergedVideoPath] = useState('');
  const [showSceneDetails, setShowSceneDetails] = useState(false);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState('');

  const hasAutoEnhancedRef = useRef(false);
  const unmountedRef = useRef(false);
  const blobUrlsRef = useRef<string[]>([]);

  const registerBlobUrl = (url: string) => {
    blobUrlsRef.current.push(url);
  };

  const cleanupAllBlobUrls = () => {
    for (const url of blobUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    blobUrlsRef.current = [];
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      cleanupAllBlobUrls();
    };
  }, []);

  const runEnhanceEpisode = async (useReroll = false) => {
    setIsEnhancing(true);
    setEnhanceError('');
    setSafetyBlockedReason('');
    setPipelineStage('idle');
    setPipelineError('');
    setActiveSceneIndex(null);
    setMergedObjectUrl(null);
    setMergedFileName('');
    setMergedVideoPath('');
    setSaveStatus('idle');
    setSaveError('');
    cleanupAllBlobUrls();

    const activeDna = useReroll && onRerollStoryDna ? onRerollStoryDna() : storyDna;

    try {
      const data = await enhanceEpisodeStoryboard({
        idea: idea.trim(),
        style,
        voice,
        mood,
        duration,
        aspectRatio,
        sceneCount: episodeSceneCount,
        previousCharacterBible,
        facelessCharacter,
        noMusic,
        story_dna: activeDna
      });

      if (unmountedRef.current) return;

      if (!data.safety_passed) {
        setSafetyBlockedReason(
          data.safety_reason ||
            'Cerita ini mengandung bagian yang belum cocok untuk film animasi anak-anak. Mari ganti menjadi petualangan yang ceria dan aman!'
        );
        setScenes([]);
        return;
      }

      setEpisodeTitle(data.title || 'Episode Animasi');
      if (data.story_dna) {
        setResolvedDna(data.story_dna);
      }
      if (data.episodeSeed && Number.isInteger(data.episodeSeed) && data.episodeSeed > 0) {
        setEpisodeSeed(data.episodeSeed);
      }
      setCharacterBible(data.character_bible ?? previousCharacterBible);
      setWorldSetting(toSafeString(data.worldVisualDna || data.world_setting));
      setScenes(
        data.scenes.map((sc) => ({
          sceneNumber: sc.sceneNumber,
          actLabel: sc.actLabel,
          shotType: sc.shotType,
          isContinuousFraming: Boolean(sc.isContinuousFraming),
          pacing: sc.pacing || sc.storyboard?.pacing,
          camera_shot: sc.camera_shot || sc.storyboard?.camera_shot,
          emotion_shift: sc.emotion_shift || sc.storyboard?.emotion_shift,
          storyboard: sc.storyboard,
          recommendedModel: (
            sc.recommendedModel || `veo-3.1-lite-8s-${aspectRatio}`
          )
            .replace(/veo-3\.1-fast/g, 'veo-3.1-lite')
            .replace(/-[46]s-/g, '-8s-'),
          compiledPrompt: toSafeString(sc.storyboard?.compiled_veo_prompt),
          status: 'waiting'
        }))
      );
      void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
    } catch (err: any) {
      if (unmountedRef.current) return;
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      const refSuffix = err?.refId ? ` (Kode: ${err.refId})` : '';
      setEnhanceError(
        `${toSafeString(err?.message ?? err, 'Gagal menyusun naskah episode dengan Sutradara AI.')}${refSuffix}`
      );
      void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
    } finally {
      if (!unmountedRef.current) {
        setIsEnhancing(false);
      }
    }
  };

  useEffect(() => {
    if (!hasAutoEnhancedRef.current) {
      hasAutoEnhancedRef.current = true;
      void runEnhanceEpisode();
    }
  }, []);

  const updateSceneAt = (index: number, patch: Partial<EpisodeSceneItem>) => {
    setScenes((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const persistEpisodeToDatabase = async (
    finalScenes: EpisodeSceneItem[],
    finalMergedFileName: string,
    finalMergedPath: string
  ) => {
    setSaveStatus('saving');
    setSaveError('');

    const nowIso = new Date().toISOString();
    const totalDurationSeconds = episodeSceneCount * duration;
    const creditsSpent = getEpisodeEstimatedCredits(episodeSceneCount, duration);

    const mergedRecord: ProjectSceneRecord = {
      sceneNumber: 0,
      isMergedEpisode: true,
      episodeSceneCount,
      actLabel: 'Episode Utuh',
      title: episodeTitle,
      idea: idea.trim(),
      style,
      voice,
      mood,
      duration: totalDurationSeconds,
      aspectRatio,
      compiledPrompt: finalScenes.map((s) => `[${s.actLabel}] ${s.compiledPrompt}`).join('\n\n'),
      videoFileName: finalMergedFileName,
      videoPath: finalMergedPath,
      createdAt: nowIso
    };

    const clipRecords: ProjectSceneRecord[] = finalScenes.map((s) => ({
      sceneNumber: s.sceneNumber,
      isEpisodeClip: true,
      episodeSceneCount,
      actLabel: s.actLabel,
      title: s.storyboard.title || `${s.actLabel} (Adegan ${s.sceneNumber})`,
      idea: idea.trim(),
      style,
      voice,
      mood,
      duration,
      aspectRatio,
      compiledPrompt: s.compiledPrompt.trim(),
      videoFileName: s.videoFileName || '',
      videoPath: s.videoPath || '',
      createdAt: nowIso
    }));

    const serializedBible =
      characterBible === null || characterBible === undefined
        ? null
        : typeof characterBible === 'string'
        ? characterBible
        : JSON.stringify(characterBible);

    try {
      const { project } = await saveProject({
        id: activeProjectId,
        title: activeProjectTitle || episodeTitle,
        character_bible: serializedBible,
        scenes: [mergedRecord, ...clipRecords],
        credits_spent: totalCreditsSpent + creditsSpent
      });
      if (!unmountedRef.current) {
        setSaveStatus('saved');
        onProjectSaved(project);
      }
    } catch (err: any) {
      if (unmountedRef.current) return;
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setSaveStatus('error');
      setSaveError(
        toSafeString(
          err?.message ?? err,
          'Episode berhasil digabung, tetapi gagal disimpan ke galeri database.'
        )
      );
    }
  };

  const runEpisodePipeline = async (startFromIndex = 0) => {
    if (scenes.length === 0) return;

    setPipelineStage('rendering');
    setPipelineError('');

    const workingScenes = scenes.map((s, idx) =>
      idx >= startFromIndex && s.status !== 'completed'
        ? { ...s, status: 'waiting' as SceneRenderStatus, error: undefined, progress: undefined }
        : s
    );
    setScenes(workingScenes);

    try {
      for (let i = startFromIndex; i < workingScenes.length; i++) {
        if (unmountedRef.current) return;
        const current = workingScenes[i];

        if (current.status === 'completed' && current.videoFileName && current.videoPath) {
          continue;
        }

        const promptToSend = current.compiledPrompt.trim();
        if (!promptToSend) {
          const msg = `Prompt untuk Adegan ${current.sceneNumber} (${current.actLabel}) tidak boleh kosong.`;
          updateSceneAt(i, { status: 'failed', error: msg });
          setPipelineStage('error');
          setPipelineError(msg);
          setActiveSceneIndex(null);
          return;
        }

        setActiveSceneIndex(i);
        updateSceneAt(i, { status: 'queued', progress: 5, error: undefined });

        const modelToSend = (
          toSafeString(current.recommendedModel).trim() ||
          `veo-3.1-lite-8s-${aspectRatio}`
        )
          .replace(/veo-3\.1-fast/g, 'veo-3.1-lite')
          .replace(/-[46]s-/g, '-8s-');

        const anchorSceneVideoUrl =
          i > 0 ? workingScenes[0]?.videoPath || undefined : undefined;
        // Only pass previousSceneVideoUrl when the scene explicitly marks continuous framing;
        // otherwise a new camera_shot/action_beat should NOT lock to the previous last frame.
        const previousSceneVideoUrl =
          i > 0 && current.isContinuousFraming
            ? workingScenes[i - 1]?.videoPath || undefined
            : undefined;

        let createdJob;
        try {
          const res = await createStudioJob(promptToSend, modelToSend, {
            seed: episodeSeed,
            sceneIndex: i,
            anchorSceneVideoUrl,
            previousSceneVideoUrl,
            projectId: activeProjectId,
            jobType: 'episode_scene',
            idea,
            title: `${episodeTitle || activeProjectTitle || 'Episode'} — ${current.actLabel}`,
            style,
            aspectRatio
          });
          createdJob = res.job;
          if (typeof createdJob.balanceAfter === 'number') {
            onCreditsChange?.(createdJob.balanceAfter);
          }
        } catch (err: any) {
          if (err instanceof SessionExpiredError) {
            onSessionExpired(err.message);
            return;
          }
          const refSuffix = err?.refId ? ` (Kode: ${err.refId})` : '';
          const msg = `${toSafeString(
            err?.message ?? err,
            `Gagal memulai render Adegan ${current.sceneNumber}.`
          )}${refSuffix}`;
          updateSceneAt(i, { status: 'failed', error: msg });
          setPipelineStage('error');
          setPipelineError(msg);
          setActiveSceneIndex(null);
          void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
          return;
        }

        let currentJob = createdJob;
        updateSceneAt(i, {
          jobId: currentJob.id,
          status:
            currentJob.status === 'processing'
              ? 'processing'
              : currentJob.status === 'completed'
              ? 'completed'
              : 'queued',
          progress: currentJob.progress
        });

        while (currentJob.status === 'queued' || currentJob.status === 'processing') {
          await new Promise((r) => setTimeout(r, 4000));
          if (unmountedRef.current) return;

          try {
            const polled = await getStudioJobStatus(currentJob.id);
            currentJob = polled.job;
            updateSceneAt(i, {
              status:
                currentJob.status === 'processing'
                  ? 'processing'
                  : currentJob.status === 'completed'
                  ? 'completed'
                  : currentJob.status === 'failed'
                  ? 'failed'
                  : 'queued',
              progress: currentJob.progress
            });
          } catch (err: any) {
            if (err instanceof SessionExpiredError) {
              onSessionExpired(err.message);
              return;
            }
            // Transient poll error: keep waiting unless unmounted
          }
        }

        if (currentJob.status !== 'completed' || !currentJob.result?.videoPath) {
          if (typeof currentJob.balanceAfter === 'number') {
            onCreditsChange?.(currentJob.balanceAfter);
          } else {
            void fetchCreditBalance().then(({ balance }) => onCreditsChange?.(balance)).catch(() => {});
          }
          const refSuffix = currentJob.refId ? ` (Kode: ${currentJob.refId})` : '';
          const msg = `${toSafeString(
            currentJob.error,
            `Adegan ${current.sceneNumber} (${current.actLabel}) gagal diproses oleh studio render.`
          )}${refSuffix}`;
          updateSceneAt(i, { status: 'failed', error: msg });
          setPipelineStage('error');
          setPipelineError(msg);
          setActiveSceneIndex(null);
          return;
        }

        const videoPath = currentJob.result.videoPath;
        const fileName = extractVideoFileName(videoPath);
        let previewObjectUrl: string | undefined;

        try {
          const fetched = await fetchProtectedStudioVideo(videoPath);
          registerBlobUrl(fetched.objectUrl);
          previewObjectUrl = fetched.objectUrl;
        } catch {
          // Preview clip is optional; merge still uses fileName
        }

        workingScenes[i] = {
          ...workingScenes[i],
          status: 'completed',
          progress: 100,
          videoPath,
          videoFileName: fileName,
          previewObjectUrl,
          error: undefined
        };
        updateSceneAt(i, workingScenes[i]);
      }

      // Semua adegan selesai -> Auto-Merge
      if (unmountedRef.current) return;
      setActiveSceneIndex(null);
      setPipelineStage('merging');

      const fileNames = workingScenes
        .map((s) => s.videoFileName || '')
        .filter(Boolean);

      if (fileNames.length < 2) {
        throw new Error('Minimal 2 adegan diperlukan untuk menggabungkan episode.');
      }

      const mergeRes = await mergeStudioVideos(fileNames);
      let finalVideoTarget = mergeRes.videoPath || mergeRes.fileName || '';

      if (!finalVideoTarget && mergeRes.job?.id) {
        let mergeJob = mergeRes.job;
        while (mergeJob.status === 'queued' || mergeJob.status === 'processing') {
          await new Promise((r) => setTimeout(r, 4000));
          if (unmountedRef.current) return;
          const polled = await getStudioJobStatus(mergeJob.id);
          mergeJob = polled.job;
        }
        if (mergeJob.status === 'completed' && mergeJob.result?.videoPath) {
          finalVideoTarget = mergeJob.result.videoPath;
        } else {
          throw new Error(
            mergeJob.error || 'Penggabungan adegan episode gagal di server studio.'
          );
        }
      }

      if (!finalVideoTarget) {
        throw new Error('Server tidak mengembalikan alamat video hasil penggabungan episode.');
      }

      const { objectUrl, fileName } = await fetchProtectedStudioVideo(finalVideoTarget);
      if (unmountedRef.current) {
        URL.revokeObjectURL(objectUrl);
        return;
      }

      registerBlobUrl(objectUrl);
      setMergedObjectUrl(objectUrl);
      setMergedFileName(fileName);
      setMergedVideoPath(finalVideoTarget);
      setPipelineStage('completed');

      playCelebrationFanfare();
      confetti({
        particleCount: 140,
        spread: 90,
        origin: { y: 0.6 },
        colors: ['#f59e0b', '#ec4899', '#0ea5e9', '#10b981', '#6366f1']
      });

      await persistEpisodeToDatabase(workingScenes, fileName, finalVideoTarget);
    } catch (err: any) {
      if (unmountedRef.current) return;
      if (err instanceof SessionExpiredError) {
        onSessionExpired(err.message);
        return;
      }
      setPipelineStage('error');
      setActiveSceneIndex(null);
      setPipelineError(
        toSafeString(err?.message ?? err, 'Terjadi kendala saat membuat atau menggabungkan episode.')
      );
    }
  };

  const firstFailedOrPendingIndex = scenes.findIndex((s) => s.status !== 'completed');
  const completedCount = scenes.filter((s) => s.status === 'completed').length;
  const remainingScenesCount = Math.max(0, scenes.length - completedCount);
  const renderOnlyRemainingCredits = getRenderVideoCreditCost(duration) * remainingScenesCount;
  const hasInsufficientCredits =
    !isUnlimitedCredits &&
    typeof studentCredits === 'number' &&
    studentCredits < renderOnlyRemainingCredits;
  const totalEstimatedCredits = getEpisodeEstimatedCredits(episodeSceneCount, duration);
  const isBusy = pipelineStage === 'rendering' || pipelineStage === 'merging';

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Loading State: Sutradara AI Episode */}
      {isEnhancing && (
        <div className="bg-white rounded-3xl p-8 sm:p-12 border-2 border-indigo-200 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 rounded-3xl bg-indigo-100 text-indigo-600 mx-auto flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Sutradara AI Sedang Menulis Naskah {episodeSceneCount} Adegan...
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
            Membagi ceritamu menjadi babak yang berkesinambungan dengan gaya{' '}
            <strong>{getStyleDisplayLabel(style)}</strong> dan karakter yang konsisten.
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
                Ups, Naskah Episode Belum Bisa Disusun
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
              onClick={() => runEnhanceEpisode(true)}
              className="min-h-[44px] py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Coba Susun Ulang Naskah</span>
            </button>
          </div>
        </div>
      )}

      {/* Safety Guardrail Block */}
      {!isEnhancing && safetyBlockedReason && (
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
                {safetyBlockedReason}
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

      {/* Main Episode One-Flow Content */}
      {!isEnhancing && !enhanceError && !safetyBlockedReason && scenes.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* KOLOM UTAMA (lg:col-span-7): Panggung Episode / Progress Tracker */}
          <div className="lg:col-span-7 space-y-5">
            {/* Case 1: Episode Completed & Merged */}
            {pipelineStage === 'completed' && mergedObjectUrl && (
              <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-emerald-200 shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>1 Episode Utuh Siap Ditonton!</span>
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                      {episodeTitle}
                    </h2>
                  </div>
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 tabular-nums">
                    {episodeSceneCount} Adegan · {episodeSceneCount * duration} Detik
                  </span>
                </div>

                {/* Video Stage bounded to max-h-[52vh] on mobile */}
                <div className="w-full rounded-2xl sm:rounded-3xl overflow-hidden bg-slate-950 border-4 border-slate-900 shadow-lg flex items-center justify-center max-h-[52vh] lg:max-h-[60vh]">
                  <video
                    src={mergedObjectUrl}
                    controls
                    playsInline
                    className="w-full max-h-[50vh] lg:max-h-[58vh] object-contain bg-black"
                  />
                </div>

                {/* PostgreSQL Auto-Save Banner */}
                {saveStatus === 'saving' && (
                  <div className="p-3 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-600 shrink-0" />
                    <span>Menyimpan episode ke galeri PostgreSQL...</span>
                  </div>
                )}
                {saveStatus === 'saved' && (
                  <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
                    <Save className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Episode tersimpan otomatis di tab Karyaku!</span>
                  </div>
                )}
                {saveStatus === 'error' && (
                  <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold space-y-1.5">
                    <p>{saveError}</p>
                    {mergedFileName && mergedVideoPath && (
                      <button
                        type="button"
                        onClick={() =>
                          persistEpisodeToDatabase(scenes, mergedFileName, mergedVideoPath)
                        }
                        className="underline font-extrabold cursor-pointer"
                      >
                        Coba Simpan Lagi
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <a
                    href={mergedObjectUrl}
                    download={slugifyMp4(episodeTitle)}
                    className="min-h-[46px] py-3 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Episode MP4</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setShowSceneDetails((v) => !v)}
                    className="min-h-[46px] py-3 px-5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Layers className="w-4 h-4" />
                    <span>
                      {showSceneDetails ? 'Tutup Rincian Adegan' : 'Lihat Rincian Adegan'}
                    </span>
                  </button>
                </div>

                {showSceneDetails && (
                  <div className="space-y-3 pt-3 border-t border-slate-100">
                    {scenes.map((sc) => (
                      <div
                        key={sc.sceneNumber}
                        className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-indigo-700">
                            Adegan {sc.sceneNumber} · {sc.actLabel}
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                            {duration} Detik
                          </span>
                        </div>
                        {sc.previewObjectUrl && (
                          <video
                            src={sc.previewObjectUrl}
                            controls
                            playsInline
                            className="w-full max-h-44 rounded-xl bg-black object-contain"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={onStartNewEpisode}
                  className="w-full min-h-[44px] py-2.5 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Buat Cerita Baru</span>
                </button>
              </div>
            )}

            {/* Case 2: Rendering or Merging in Progress */}
            {isBusy && (
              <div className="bg-white rounded-3xl p-6 sm:p-8 border-2 border-indigo-300 shadow-sm text-center space-y-5">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-gradient-to-tr from-indigo-500 to-rose-500 mx-auto flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
                  <Rocket className="w-8 h-8 sm:w-10 sm:h-10 animate-bounce" />
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                    {pipelineStage === 'merging'
                      ? 'Menggabungkan Semua Adegan Jadi 1 Film...'
                      : activeSceneIndex !== null
                      ? `Sedang Merender Adegan ${activeSceneIndex + 1} dari ${scenes.length} (${scenes[activeSceneIndex]?.actLabel})`
                      : 'Memulai Produksi Episode...'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium">
                    Setiap adegan dibuat berurutan agar karakter konsisten, lalu otomatis digabung menjadi 1 MP4.
                  </p>
                </div>

                {/* Overall Progress Bar */}
                <div className="space-y-1.5 text-left">
                  <div className="flex items-center justify-between text-xs font-extrabold text-slate-700">
                    <span>Kemajuan Episode</span>
                    <span className="tabular-nums">
                      {completedCount} / {scenes.length} Adegan Selesai
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden border border-slate-200">
                    <div
                      className="bg-gradient-to-r from-indigo-500 to-emerald-500 h-full transition-all duration-500"
                      style={{
                        width: `${Math.max(
                          8,
                          Math.round(
                            ((completedCount + (pipelineStage === 'merging' ? 0.5 : 0)) /
                              (scenes.length + 0.5)) *
                              100
                          )
                        )}%`
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Case 3: Ready to Render or Partial Retry */}
            {!isBusy && pipelineStage !== 'completed' && (
              <div className="bg-white rounded-3xl p-5 sm:p-7 border-2 border-slate-200/80 shadow-sm space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
                      <Layers className="w-4 h-4" />
                      <span>Panggung Episode · {episodeSceneCount} Adegan</span>
                    </span>
                    <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                      {episodeTitle}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => runEnhanceEpisode(true)}
                    className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-indigo-600" />
                    <span className="hidden sm:inline">Susun Ulang</span>
                  </button>
                </div>

                {/* Stage Preview */}
                <div className="rounded-2xl bg-slate-950 p-6 flex flex-col items-center justify-center min-h-[190px] text-center gap-3 border-4 border-slate-900">
                  <div
                    className={`rounded-2xl bg-gradient-to-br from-indigo-400/20 to-rose-500/20 border-2 border-dashed border-indigo-300/60 flex flex-col items-center justify-center gap-2 p-4 ${
                      aspectRatio === 'landscape' ? 'w-56 aspect-video' : 'h-36 aspect-[9/16]'
                    }`}
                  >
                    <Film className="w-8 h-8 text-indigo-300" />
                    <span className="text-xs font-extrabold text-white">
                      {aspectRatio === 'landscape' ? '16:9' : '9:16'} ·{' '}
                      {episodeSceneCount * duration} Detik
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 max-w-sm">
                    Periksa daftar adegan di bawah atau di samping, lalu klik tombol untuk merender &amp; menggabungkan episode secara otomatis!
                  </p>
                </div>

                {pipelineError && (
                  <div
                    role="alert"
                    className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                    <span>{pipelineError}</span>
                  </div>
                )}

                {(typeof studentCredits === 'number' || isUnlimitedCredits) && (
                  <div
                    className={`p-3.5 rounded-2xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                      hasInsufficientCredits
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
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
                        ? `Token belum cukup (butuh ${renderOnlyRemainingCredits} Kredit)`
                        : `Biaya Render (${remainingScenesCount} adegan): ${formatCreditBadge(renderOnlyRemainingCredits)}`}
                    </span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onBackToStep(4)}
                    className="w-full sm:w-auto min-h-[44px] py-3 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Kembali</span>
                  </button>

                  {pipelineStage === 'error' && firstFailedOrPendingIndex > 0 ? (
                    <button
                      type="button"
                      disabled={hasInsufficientCredits}
                      onClick={() => runEpisodePipeline(firstFailedOrPendingIndex)}
                      className="w-full sm:w-auto min-h-[48px] py-3.5 px-7 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className="w-5 h-5" />
                      <span>
                        Lanjutkan Render dari Adegan {firstFailedOrPendingIndex + 1}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={hasInsufficientCredits}
                      onClick={() => runEpisodePipeline(0)}
                      className="w-full sm:w-auto min-h-[48px] py-3.5 px-7 rounded-2xl bg-gradient-to-r from-indigo-600 to-emerald-500 hover:from-indigo-700 hover:to-emerald-600 text-white font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>Buat 1 Episode Utuh</span>
                      <span className="ml-1 px-2 py-0.5 rounded-lg bg-white/20 text-[11px] font-extrabold inline-flex items-center gap-1 tabular-nums">
                        <Coins className="w-3 h-3" />
                        {formatCreditBadge(totalEstimatedCredits)}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* KOLOM SEKUNDER (lg:col-span-5): Daftar Adegan Vertikal (One Flow) + Panduan Karakter */}
          <div className="lg:col-span-5 bg-white rounded-3xl p-5 sm:p-6 border-2 border-slate-200/80 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <Clapperboard className="w-5 h-5 text-indigo-600" />
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Urutan Adegan
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold uppercase tracking-wider">
                  Naskah Episode Berkelanjutan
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
              <span className="text-xs font-bold text-slate-500 flex items-center gap-1 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {episodeSceneCount * duration}s
              </span>
            </div>

            {(characterBible || worldSetting || resolvedDna) && (
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                {resolvedDna && (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                      {GENRE_MOOD_LABELS[resolvedDna.genre_mood]}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-white text-slate-700 border border-slate-200 text-[10px] font-bold">
                      {STORY_ARC_LABELS[resolvedDna.story_arc]}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-white text-slate-700 border border-slate-200 text-[10px] font-bold">
                      {AUDIO_MODE_LABELS[resolvedDna.audio_mode]}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-white text-slate-700 border border-slate-200 text-[10px] font-bold">
                      {MUSIC_DIRECTION_LABELS[resolvedDna.music_direction]}
                    </span>
                  </div>
                )}
                {characterBible && (
                  <div>
                    <span className="font-extrabold text-slate-700 uppercase tracking-wider block mb-0.5">
                      Kunci Karakter Konsisten
                    </span>
                    <p className="leading-relaxed">{formatBibleSummary(characterBible)}</p>
                  </div>
                )}
                {worldSetting && (
                  <div className={characterBible ? 'pt-2 border-t border-slate-200' : ''}>
                    <span className="font-extrabold text-slate-700 uppercase tracking-wider block mb-0.5">
                      Latar Dunia Konsisten
                    </span>
                    <p className="leading-relaxed">{worldSetting}</p>
                  </div>
                )}
              </div>
            )}

            {/* Vertical One-Flow Scene Cards (NO horizontal scroll) */}
            <div className="space-y-3">
              {scenes.map((sc, idx) => {
                const isPromptOpen = Boolean(openPromptMap[sc.sceneNumber]);
                const statusBadge =
                  sc.status === 'completed'
                    ? { text: 'Selesai', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
                    : sc.status === 'processing'
                    ? {
                        text: `Sedang Merender ${typeof sc.progress === 'number' ? `${sc.progress}%` : ''}`.trim(),
                        cls: 'bg-indigo-100 text-indigo-800 border-indigo-200'
                      }
                    : sc.status === 'queued'
                    ? { text: 'Dalam Antrean...', cls: 'bg-amber-100 text-amber-800 border-amber-200' }
                    : sc.status === 'failed'
                    ? { text: 'Gagal', cls: 'bg-rose-100 text-rose-800 border-rose-200' }
                    : { text: 'Menunggu', cls: 'bg-slate-100 text-slate-600 border-slate-200' };

                return (
                  <div
                    key={sc.sceneNumber}
                    className={`p-4 rounded-2xl border-2 space-y-2.5 transition-all ${
                      sc.status === 'completed'
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : sc.status === 'processing' || sc.status === 'queued'
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : sc.status === 'failed'
                        ? 'border-rose-300 bg-rose-50/40'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 block">
                          Adegan {sc.sceneNumber} · {sc.actLabel}
                        </span>
                        {sc.shotType && (
                          <span className="text-[10px] font-bold text-slate-500 block">
                            {sc.shotType}
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border shrink-0 ${statusBadge.cls}`}
                      >
                        {statusBadge.text}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <p className="text-slate-700 leading-relaxed">
                        <strong className="text-sky-800">Gaya &amp; Pencahayaan:</strong>{' '}
                        {sc.storyboard.visual_style || style}
                      </p>
                      <p className="text-slate-700 leading-relaxed">
                        <strong className="text-indigo-800">Kamera:</strong>{' '}
                        {sc.camera_shot || sc.storyboard.camera || sc.shotType || '-'}
                      </p>
                      {(sc.pacing || sc.emotion_shift || sc.storyboard.pacing || sc.storyboard.emotion_shift) && (
                        <div className="flex flex-wrap gap-1.5">
                          {(sc.pacing || sc.storyboard.pacing) && (
                            <span className="px-2 py-0.5 rounded-md bg-white text-indigo-800 border border-indigo-200 text-[10px] font-bold">
                              Pacing: {sc.pacing || sc.storyboard.pacing}
                            </span>
                          )}
                          {(sc.emotion_shift || sc.storyboard.emotion_shift) && (
                            <span className="px-2 py-0.5 rounded-md bg-white text-slate-700 border border-slate-200 text-[10px] font-bold">
                              {sc.emotion_shift || sc.storyboard.emotion_shift}
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-slate-800 font-semibold leading-relaxed">
                        <strong className="text-amber-800">Aksi Adegan:</strong>{' '}
                        {sc.storyboard.action || sc.storyboard.title || 'Aksi adegan'}
                      </p>
                      <p className="text-slate-700 leading-relaxed">
                        <strong className="text-emerald-800">Dialog / VO &amp; Suara:</strong>{' '}
                        {sc.storyboard.dialogue_or_vo !== undefined
                          ? sc.storyboard.dialogue_or_vo
                            ? `"${sc.storyboard.dialogue_or_vo}"`
                            : '(Tanpa dialog)'
                          : sc.storyboard.audio?.dialogue
                          ? `"${sc.storyboard.audio.dialogue}"`
                          : '-'}{' '}
                        {sc.storyboard.sfx_ambience || sc.storyboard.audio?.sfx_and_music
                          ? `· ${sc.storyboard.sfx_ambience || sc.storyboard.audio?.sfx_and_music}`
                          : ''}
                        {sc.storyboard.music_cue ? ` · Music: ${sc.storyboard.music_cue}` : ''}
                      </p>
                    </div>

                    {sc.error && (
                      <p className="text-[11px] font-bold text-rose-700">{sc.error}</p>
                    )}

                    {sc.previewObjectUrl && pipelineStage !== 'completed' && (
                      <video
                        src={sc.previewObjectUrl}
                        controls
                        playsInline
                        className="w-full max-h-40 rounded-xl bg-black object-contain"
                      />
                    )}

                    {!isBusy && pipelineStage !== 'completed' && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenPromptMap((prev) => ({
                              ...prev,
                              [sc.sceneNumber]: !prev[sc.sceneNumber]
                            }))
                          }
                          className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-extrabold flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span>Prompt Final untuk AI (Veo 3.1 Lite)</span>
                          {isPromptOpen ? (
                            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                          )}
                        </button>

                        {isPromptOpen && (
                          <textarea
                            rows={3}
                            value={sc.compiledPrompt}
                            onChange={(e) =>
                              updateSceneAt(idx, { compiledPrompt: e.target.value })
                            }
                            className="mt-2 w-full px-3 py-2 rounded-xl bg-white border-2 border-slate-200 focus:border-indigo-400 text-xs font-semibold text-slate-800 outline-none leading-relaxed"
                          />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
