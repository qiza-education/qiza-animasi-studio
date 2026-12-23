/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - ADAPTIVE 5-STEP WIZARD CONTROLLER
 * File: src/components/wizard/AnimationWizard.tsx
 */

import React, { useState } from 'react';
import {
  ArrowRight,
  Clock,
  Coins,
  Film,
  Mic,
  Monitor,
  Palette,
  Smartphone
} from 'lucide-react';
import {
  CREDIT_COSTS,
  formatCreditBadge,
  getEpisodeEstimatedCredits,
  getRenderVideoCreditCost
} from '../../config/credits';
import {
  AnimationProject,
  CharacterBible,
  EpisodeSceneCount,
  ProductionMode,
  ProjectSceneRecord,
  StoryDna,
  VideoAspectRatio,
  VideoDuration
} from '../../types';
import { stopVoicePreview } from '../../utils/audioSynthesizer';
import {
  DEFAULT_STORY_DNA,
  GENRE_MOOD_LABELS,
  loadRecentStoryDnaHistory,
  resolveStoryDnaForGeneration,
  saveResolvedStoryDnaToHistory
} from '../../utils/storyDna';
import { Step1Idea } from './Step1Idea';
import { Step2StyleCards } from './Step2StyleCards';
import { Step3VoiceCards } from './Step3VoiceCards';
import { Step4FormatDuration } from './Step4FormatDuration';
import { Step5DirectorRender } from './Step5DirectorRender';
import { WizardProgress, WizardStep } from './WizardProgress';

interface AnimationWizardProps {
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
  const [step, setStep] = useState<WizardStep>(1);
  const [maxVisitedStep, setMaxVisitedStep] = useState<WizardStep>(1);

  const [idea, setIdea] = useState('');
  const [storyDna, setStoryDna] = useState<StoryDna>(DEFAULT_STORY_DNA);
  const [recentStoryDna, setRecentStoryDna] = useState<StoryDna[]>(() =>
    loadRecentStoryDnaHistory()
  );
  const [resolvedStoryDna, setResolvedStoryDna] = useState<StoryDna | null>(null);
  const [style, setStyle] = useState('3D Pixar Cartoon');
  const [facelessCharacter, setFacelessCharacter] = useState(false);
  const [voice, setVoice] = useState('Anak Indonesia Ceria');
  const [noMusic, setNoMusic] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<VideoAspectRatio>('landscape');
  const duration: VideoDuration = 8;
  const [productionMode, setProductionMode] = useState<ProductionMode>('single');
  const [episodeSceneCount, setEpisodeSceneCount] = useState<EpisodeSceneCount>(3);
  const [step5RunKey, setStep5RunKey] = useState(0);

  const handleChangeProductionMode = (nextMode: ProductionMode) => {
    setProductionMode(nextMode);
  };

  const goToStep = (next: WizardStep) => {
    stopVoicePreview();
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

  const canProceedFromStep1 = idea.trim().length >= 5;
  const estimatedCredits =
    productionMode === 'episode'
      ? getEpisodeEstimatedCredits(episodeSceneCount, duration)
      : CREDIT_COSTS.ENHANCE_STORYBOARD + getRenderVideoCreditCost(duration);

  const nextButtonLabel =
    step === 1
      ? 'Lanjut ke Gaya Visual'
      : step === 2
      ? 'Lanjut ke Suara'
      : step === 3
      ? 'Lanjut ke Format & Durasi'
      : productionMode === 'episode'
      ? 'Susun Naskah Episode AI'
      : 'Susun Storyboard AI';

  const isNextDisabled = step === 1 && !canProceedFromStep1;

  return (
    <div className="space-y-4 sm:space-y-6">
      <WizardProgress
        currentStep={step}
        maxVisitedStep={maxVisitedStep}
        onSelectStep={(s) => goToStep(s)}
      />

      {/* Ringkasan Mini untuk Layar < lg pada Langkah 1–4 */}
      {step < 5 && (
        <div className="lg:hidden bg-white rounded-2xl px-3.5 py-2.5 border border-amber-100 flex items-center justify-between gap-2 text-xs font-bold text-slate-600">
          <div className="flex items-center gap-2 min-w-0 truncate">
            <span className="text-amber-600 font-extrabold shrink-0">
              {productionMode === 'episode'
                ? `Episode (${episodeSceneCount} Adegan)`
                : `Adegan #${sceneNumber}`}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="truncate">{style}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="shrink-0 tabular-nums">
              {productionMode === 'episode'
                ? `${episodeSceneCount * duration}s`
                : `${duration}s`}{' '}
              ({aspectRatio === 'landscape' ? '16:9' : '9:16'})
            </span>
          </div>
          <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200 shrink-0 tabular-nums text-[11px]">
            {formatCreditBadge(estimatedCredits)}
          </span>
        </div>
      )}

      {/* Adaptive Split Layout */}
      {step < 5 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Main Column */}
          <div className="lg:col-span-8 min-w-0">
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
                onChangeProductionMode={handleChangeProductionMode}
                onChangeEpisodeSceneCount={setEpisodeSceneCount}
                onChangeAspectRatio={setAspectRatio}
                onBack={() => goToStep(3)}
                onNext={() => goToStep(5)}
              />
            )}
          </div>

          {/* Right Sticky Live Project Summary & Preview Panel (Desktop lg+) */}
          <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24">
            <div className="bg-white rounded-3xl p-6 border-2 border-amber-100 shadow-sm space-y-5">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Film className="w-5 h-5 text-amber-500" />
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    Ringkasan Proyek
                  </h3>
                </div>
                <span className="text-xs font-extrabold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200">
                  {productionMode === 'episode'
                    ? `Episode · ${episodeSceneCount} Adegan`
                    : `Adegan #${sceneNumber}`}
                </span>
              </div>

              {/* Live Aspect Ratio Frame Preview */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 flex flex-col items-center justify-center gap-2.5 min-h-[140px]">
                {aspectRatio === 'landscape' ? (
                  <div className="w-36 aspect-video rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 border-[3px] border-slate-800 shadow-sm flex items-center justify-center text-white text-xs font-black">
                    16:9 ·{' '}
                    {productionMode === 'episode'
                      ? `${episodeSceneCount * duration}s`
                      : `${duration}s`}
                  </div>
                ) : (
                  <div className="h-28 aspect-[9/16] rounded-xl bg-gradient-to-b from-rose-400 to-amber-400 border-[3px] border-slate-800 shadow-sm flex items-center justify-center text-white text-xs font-black">
                    9:16
                  </div>
                )}
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  {aspectRatio === 'landscape' ? (
                    <Monitor className="w-3.5 h-3.5 text-sky-600" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5 text-rose-600" />
                  )}
                  <span>
                    {aspectRatio === 'landscape'
                      ? 'Horizontal (TV & Laptop)'
                      : 'Vertikal (HP & Shorts)'}
                  </span>
                </div>
              </div>

              {/* Real-time Details */}
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-slate-400 font-bold uppercase tracking-wider block">
                    Ide Cerita
                  </span>
                  <p className="font-semibold text-slate-800 mt-0.5 line-clamp-3 leading-relaxed">
                    {idea.trim() || 'Belum ada cerita ditulis...'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <span className="text-slate-400 font-bold flex items-center gap-1">
                      <Palette className="w-3 h-3 text-sky-500" />
                      Gaya
                    </span>
                    <span className="font-bold text-slate-800 mt-0.5 block truncate">
                      {style}
                    </span>
                    {facelessCharacter && (
                      <span className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold">
                        Tanpa Mata (Islami)
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold flex items-center gap-1">
                      <Clock className="w-3 h-3 text-amber-500" />
                      Durasi
                    </span>
                    <span className="font-bold text-slate-800 mt-0.5 block tabular-nums">
                      {productionMode === 'episode'
                        ? `${episodeSceneCount * duration} Detik (${episodeSceneCount}×${duration}s)`
                        : `${duration} Detik`}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <span className="text-slate-400 font-bold block">
                    Genre &amp; Story DNA
                  </span>
                  <span className="font-bold text-slate-800 mt-0.5 block truncate">
                    {GENRE_MOOD_LABELS[storyDna.genre_mood]}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <span className="text-slate-400 font-bold flex items-center gap-1">
                    <Mic className="w-3 h-3 text-emerald-500" />
                    Karakter Suara
                  </span>
                  <span className="font-bold text-slate-800 mt-0.5 block truncate">
                    {voice}
                  </span>
                  {noMusic && (
                    <span className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold">
                      Tanpa Musik (Islami)
                    </span>
                  )}
                </div>
              </div>

              {/* Credit Estimate */}
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-500" />
                  Estimasi Kredit
                </span>
                <span className="font-extrabold text-amber-950 tabular-nums">
                  {formatCreditBadge(estimatedCredits)}
                </span>
              </div>

              {/* Desktop Summary Quick Next Button */}
              <button
                type="button"
                disabled={isNextDisabled}
                onClick={() => goToStep((step + 1) as WizardStep)}
                className="w-full min-h-[44px] py-3 px-5 rounded-2xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span>{nextButtonLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </aside>
        </div>
      ) : (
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
          duration={duration}
          aspectRatio={aspectRatio}
          sceneNumber={sceneNumber}
          previousCharacterBible={previousCharacterBible}
          activeProjectId={activeProjectId}
          activeProjectTitle={activeProjectTitle}
          existingScenes={existingScenes}
          totalCreditsSpent={totalCreditsSpent}
          onBackToStep={(target) => goToStep(target)}
          onProjectSaved={onProjectSaved}
          onContinueNextScene={handleContinue}
          onSessionExpired={onSessionExpired}
        />
      )}
    </div>
  );
};
