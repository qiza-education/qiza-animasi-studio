/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - 5-STEP WIZARD CONTROLLER
 * File: src/components/AnimationWizard.tsx
 */

import React, { useEffect, useState } from 'react';
import {
  AnimationProject,
  CharacterBible,
  EpisodeSceneCount,
  PersistedStudioJob,
  ProductionMode,
  ProjectSceneRecord,
  StoryDna,
  VideoAspectRatio,
  VideoDuration
} from '../types';
import {
  clearPendingSubmissionMarker,
  listMyStudioJobs,
  PendingSubmissionMarker,
  readPendingSubmissionMarker,
  setActiveStudioUserId
} from '../services/studioApi';
import {
  DEFAULT_STORY_DNA,
  GENRE_MOOD_LABELS,
  loadRecentStoryDnaHistory,
  resolveStoryDnaForGeneration,
  saveResolvedStoryDnaToHistory
} from '../utils/storyDna';
import { Step1Idea } from './wizard/Step1Idea';
import { Step2StyleCards } from './wizard/Step2StyleCards';
import { Step3VoiceCards } from './wizard/Step3VoiceCards';
import { Step4FormatDuration } from './wizard/Step4FormatDuration';
import { Step5DirectorRender } from './wizard/Step5DirectorRender';
import { WizardProgress, WizardStep } from './wizard/WizardProgress';

interface AnimationWizardProps {
  studentId?: string;
  studentCredits?: number;
  isUnlimitedCredits?: boolean;
  onCreditsChange?: (nextBalance: number) => void;
  activeProjectId?: string;
  activeProjectTitle: string;
  existingScenes: ProjectSceneRecord[];
  totalCreditsSpent: number;
  sceneNumber: number;
  previousCharacterBible: CharacterBible;
  onChangeCharacterBible: (bible: CharacterBible) => void;
  onResetProjectSession: () => void;
  onProjectSaved: (project: AnimationProject) => void;
  onContinueNextScene: (nextBible: CharacterBible) => void;
  onSessionExpired: (message: string) => void;
}

export const AnimationWizard: React.FC<AnimationWizardProps> = ({
  studentId,
  studentCredits,
  isUnlimitedCredits = false,
  onCreditsChange,
  activeProjectId,
  activeProjectTitle,
  existingScenes,
  totalCreditsSpent,
  sceneNumber,
  previousCharacterBible,
  onChangeCharacterBible,
  onResetProjectSession,
  onProjectSaved,
  onContinueNextScene,
  onSessionExpired
}) => {
  const draftStorageKey = studentId ? `qiza_animasi_draft_${studentId}` : null;

  const readSavedDraft = (): Record<string, any> | null => {
    if (!draftStorageKey) return null;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };

  const [initialDraft] = useState<Record<string, any> | null>(() => readSavedDraft());
  const [restoredFromDraft, setRestoredFromDraft] = useState(() => Boolean(initialDraft));
  const [activeServerJobs, setActiveServerJobs] = useState<PersistedStudioJob[]>([]);
  const [pendingSubmission, setPendingSubmission] = useState<PendingSubmissionMarker | null>(() =>
    readPendingSubmissionMarker(studentId)
  );

  const [step, setStep] = useState<WizardStep>(() => {
    const s = Number(initialDraft?.currentStep);
    return s >= 1 && s <= 5 ? (s as WizardStep) : 1;
  });
  const [maxVisitedStep, setMaxVisitedStep] = useState<WizardStep>(() => {
    const s = Number(initialDraft?.currentStep);
    return s >= 1 && s <= 5 ? (s as WizardStep) : 1;
  });

  const [idea, setIdea] = useState(() =>
    typeof initialDraft?.idea === 'string' ? initialDraft.idea : ''
  );
  const [storyDna, setStoryDna] = useState<StoryDna>(() =>
    initialDraft?.story_dna && typeof initialDraft.story_dna === 'object'
      ? initialDraft.story_dna
      : DEFAULT_STORY_DNA
  );
  const [recentStoryDna, setRecentStoryDna] = useState<StoryDna[]>(() =>
    loadRecentStoryDnaHistory()
  );
  const [resolvedStoryDna, setResolvedStoryDna] = useState<StoryDna | null>(() =>
    initialDraft?.resolvedStoryDna && typeof initialDraft.resolvedStoryDna === 'object'
      ? initialDraft.resolvedStoryDna
      : null
  );
  const [style, setStyle] = useState(() =>
    typeof initialDraft?.style === 'string' && initialDraft.style
      ? initialDraft.style
      : '3D Pixar Cartoon'
  );
  const [facelessCharacter, setFacelessCharacter] = useState(() =>
    Boolean(initialDraft?.facelessCharacter)
  );
  const [voice, setVoice] = useState(() =>
    typeof initialDraft?.voice === 'string' && initialDraft.voice
      ? initialDraft.voice
      : 'Anak Indonesia Ceria'
  );
  const [noMusic, setNoMusic] = useState(() => Boolean(initialDraft?.noMusic));
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>(() =>
    initialDraft?.aspectRatio === 'portrait' ? 'portrait' : 'landscape'
  );
  const duration: VideoDuration = 8;
  const [productionMode, setProductionMode] = useState<ProductionMode>(() =>
    initialDraft?.productionMode === 'episode' ? 'episode' : 'single'
  );
  const [episodeSceneCount, setEpisodeSceneCount] = useState<EpisodeSceneCount>(() => {
    const c = Number(initialDraft?.episodeSceneCount);
    return c === 2 || c === 4 ? c : 3;
  });
  const [step5RunKey, setStep5RunKey] = useState(0);

  // Debounced per-user draft auto-save (400ms)
  useEffect(() => {
    if (!draftStorageKey) return;
    const timer = window.setTimeout(() => {
      try {
        const hasMeaningfulInput =
          Boolean(idea.trim()) ||
          step > 1 ||
          facelessCharacter ||
          noMusic ||
          productionMode === 'episode';
        if (!hasMeaningfulInput) return;
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            currentStep: step,
            idea,
            style,
            aspectRatio,
            duration,
            facelessCharacter,
            noMusic,
            voice,
            story_dna: storyDna,
            resolvedStoryDna,
            productionMode,
            episodeSceneCount,
            projectTitle: activeProjectTitle,
            activeJobIds: activeServerJobs.map((j) => j.job_id),
            savedAt: Date.now()
          })
        );
      } catch {
        // ignore storage quota errors
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [
    draftStorageKey,
    step,
    idea,
    style,
    aspectRatio,
    duration,
    facelessCharacter,
    noMusic,
    voice,
    storyDna,
    resolvedStoryDna,
    productionMode,
    episodeSceneCount,
    activeProjectTitle,
    activeServerJobs
  ]);

  // Check active server-side jobs on mount/reload and poll until submitting/queued/processing jobs settle
  useEffect(() => {
    setActiveStudioUserId(studentId);
    if (!studentId) {
      setPendingSubmission(null);
      return;
    }
    let cancelled = false;
    let timer: number | null = null;

    const refreshActiveJobs = async () => {
      try {
        const { jobs } = await listMyStudioJobs();
        if (cancelled) return;
        const active = (jobs || []).filter(
          (j) => j.status === 'submitting' || j.status === 'queued' || j.status === 'processing'
        );
        setActiveServerJobs(active);
        const marker = readPendingSubmissionMarker(studentId);
        if (active.length > 0 && marker) {
          clearPendingSubmissionMarker(studentId);
          setPendingSubmission(null);
        } else {
          setPendingSubmission(marker);
        }
        if (!cancelled && (active.length > 0 || marker)) {
          timer = window.setTimeout(() => void refreshActiveJobs(), 4000);
        }
      } catch {
        // ignore transient polling error
      }
    };

    void refreshActiveJobs();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [studentId]);

  const handleStartFresh = () => {
    const hasEdits = Boolean(idea.trim()) || step > 1 || activeServerJobs.length > 0;
    if (hasEdits && !window.confirm('Mulai cerita baru dan bersihkan draf saat ini?')) {
      return;
    }
    if (draftStorageKey) {
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }
    }
    setRestoredFromDraft(false);
    setIdea('');
    setStoryDna(DEFAULT_STORY_DNA);
    setResolvedStoryDna(null);
    setStyle('3D Pixar Cartoon');
    setFacelessCharacter(false);
    setVoice('Anak Indonesia Ceria');
    setNoMusic(false);
    setAspectRatio('landscape');
    setProductionMode('single');
    setEpisodeSceneCount(3);
    setStep(1);
    setMaxVisitedStep(1);
    onResetProjectSession();
  };

  const goToStep = (next: WizardStep) => {
    setStep(next);
    if (next > maxVisitedStep) {
      setMaxVisitedStep(next);
    }
    if (next === 5) {
      const nextResolved = resolveStoryDnaForGeneration(storyDna, recentStoryDna, noMusic);
      setResolvedStoryDna(nextResolved);
      setRecentStoryDna(saveResolvedStoryDnaToHistory(nextResolved));
      setStep5RunKey((k) => k + 1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRerollStoryDna = (): StoryDna => {
    const history = loadRecentStoryDnaHistory();
    const nextResolved = resolveStoryDnaForGeneration(storyDna, history, noMusic);
    setResolvedStoryDna(nextResolved);
    setRecentStoryDna(saveResolvedStoryDnaToHistory(nextResolved));
    return nextResolved;
  };

  const handleContinue = (nextBible: CharacterBible) => {
    onContinueNextScene(nextBible);
    setIdea('');
    setStep(1);
    setMaxVisitedStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetCharacter = () => {
    onChangeCharacterBible(null);
    onResetProjectSession();
  };

  return (
    <div className="space-y-6">
      {restoredFromDraft && (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>Progres sebelumnya dipulihkan otomatis.</span>
          <button
            type="button"
            onClick={handleStartFresh}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 font-extrabold cursor-pointer"
          >
            Mulai Baru
          </button>
        </div>
      )}

      {(pendingSubmission || activeServerJobs.length > 0) && (
        <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 text-xs font-semibold">
          {pendingSubmission || activeServerJobs.some((j) => j.status === 'submitting')
            ? 'Proses videomu sebelumnya sedang dicek/dilanjutkan di server. Jika gagal sebelum tercatat, kredit otomatis dikembalikan.'
            : `Videomu sedang diproses di server (${activeServerJobs.length} antrean aktif). Aman kalau halaman di-refresh atau tab tertutup—hasilnya otomatis masuk ke akunmu di Proyek Saya.`}
        </div>
      )}

      <WizardProgress
        currentStep={step}
        maxVisitedStep={maxVisitedStep}
        onSelectStep={(s) => goToStep(s)}
      />

      {step === 1 && (
        <Step1Idea
          idea={idea}
          storyDna={storyDna}
          sceneNumber={sceneNumber}
          previousCharacterBible={previousCharacterBible}
          onChangeIdea={setIdea}
          onChangeStoryDna={setStoryDna}
          onResetCharacter={handleResetCharacter}
          onNext={() => goToStep(2)}
        />
      )}

      {step === 2 && (
        <Step2StyleCards
          selectedStyle={style}
          facelessCharacter={facelessCharacter}
          onSelectStyle={setStyle}
          onToggleFacelessCharacter={setFacelessCharacter}
          onBack={() => goToStep(1)}
          onNext={() => goToStep(3)}
        />
      )}

      {step === 3 && (
        <Step3VoiceCards
          selectedVoice={voice}
          noMusic={noMusic}
          onSelectVoice={setVoice}
          onToggleNoMusic={setNoMusic}
          onBack={() => goToStep(2)}
          onNext={() => goToStep(4)}
        />
      )}

      {step === 4 && (
        <Step4FormatDuration
          productionMode={productionMode}
          episodeSceneCount={episodeSceneCount}
          aspectRatio={aspectRatio}
          onChangeProductionMode={setProductionMode}
          onChangeEpisodeSceneCount={setEpisodeSceneCount}
          onChangeAspectRatio={setAspectRatio}
          onBack={() => goToStep(3)}
          onNext={() => goToStep(5)}
        />
      )}

      {step === 5 && (
        <Step5DirectorRender
          key={step5RunKey}
          productionMode={productionMode}
          episodeSceneCount={episodeSceneCount}
          idea={idea}
          style={style}
          facelessCharacter={facelessCharacter}
          voice={voice}
          noMusic={noMusic}
          mood={GENRE_MOOD_LABELS[(resolvedStoryDna || storyDna).genre_mood]}
          storyDna={resolvedStoryDna || resolveStoryDnaForGeneration(storyDna, recentStoryDna, noMusic)}
          onRerollStoryDna={handleRerollStoryDna}
          studentCredits={studentCredits}
          isUnlimitedCredits={isUnlimitedCredits}
          onCreditsChange={onCreditsChange}
          duration={duration}
          aspectRatio={aspectRatio}
          sceneNumber={sceneNumber}
          previousCharacterBible={previousCharacterBible}
          activeProjectId={activeProjectId}
          activeProjectTitle={activeProjectTitle}
          existingScenes={existingScenes}
          totalCreditsSpent={totalCreditsSpent}
          onBackToStep={(target) => goToStep(target)}
          resumedJob={activeServerJobs.find((j) => j.job_type === 'single') || null}
          onProjectSaved={(saved) => {
            if (draftStorageKey) {
              try {
                localStorage.removeItem(draftStorageKey);
              } catch {
                // ignore
              }
            }
            setRestoredFromDraft(false);
            onProjectSaved(saved);
          }}
          onContinueNextScene={handleContinue}
          onSessionExpired={onSessionExpired}
        />
      )}
    </div>
  );
};
