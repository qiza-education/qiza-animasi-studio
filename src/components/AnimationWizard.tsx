/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - 5-STEP WIZARD CONTROLLER
 * File: src/components/AnimationWizard.tsx
 */

import React, { useState } from 'react';
import {
  AnimationProject,
  CharacterBible,
  EpisodeSceneCount,
  ProductionMode,
  ProjectSceneRecord,
  StoryDna,
  VideoAspectRatio,
  VideoDuration
} from '../types';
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
          onProjectSaved={onProjectSaved}
          onContinueNextScene={handleContinue}
          onSessionExpired={onSessionExpired}
        />
      )}
    </div>
  );
};
