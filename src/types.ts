/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - TYPESCRIPT MODELS
 * File: src/types.ts
 */

export type VideoDuration = 8;

export type VideoAspectRatio = 'landscape' | 'portrait';

export type ProductionMode = 'single' | 'episode';

export type EpisodeSceneCount = 2 | 3 | 4;

export type CharacterBible = Record<string, unknown> | string | null;

export interface QizaStudent {
  user_id: string;
  name: string;
  jenjang?: string;
  kelas?: string;
  plan?: string;
  credits: number;
}

export interface SsoStatusResponse {
  authenticated: boolean;
  student?: QizaStudent;
  sessionToken?: string;
  devBypass?: boolean;
  code?: string;
  error?: string;
}

export interface EnhancePromptPayload {
  idea: string;
  style: string;
  voice: string;
  mood: string;
  duration: number;
  aspectRatio: VideoAspectRatio;
  previousCharacterBible: CharacterBible;
  mode?: ProductionMode;
  facelessCharacter?: boolean;
  noMusic?: boolean;
}

export interface StoryboardAudio {
  voice_type?: string;
  dialogue?: string;
  sfx_and_music?: string;
}

export interface Storyboard {
  safety_passed: boolean;
  safety_reason?: string;
  production_mode?: ProductionMode;
  faceless_character?: boolean;
  no_music?: boolean;
  title?: string;
  visual_style?: string;
  camera?: string;
  action?: string;
  world_setting?: string;
  audio?: StoryboardAudio;
  compiled_veo_prompt?: string;
  character_bible?: CharacterBible;
}

export interface EnhancePromptResponse {
  storyboard: Storyboard;
  recommendedModel: string;
  meta?: Record<string, unknown>;
}

export interface EnhanceEpisodePayload {
  idea: string;
  style: string;
  voice: string;
  mood: string;
  duration: number;
  aspectRatio: VideoAspectRatio;
  sceneCount: EpisodeSceneCount;
  previousCharacterBible: CharacterBible;
  facelessCharacter?: boolean;
  noMusic?: boolean;
}

export interface EpisodeStoryboardScene {
  sceneNumber: number;
  actLabel: string;
  shotType?: string;
  storyboard: Storyboard;
  recommendedModel: string;
}

export interface EnhanceEpisodeResponse {
  title: string;
  safety_passed: boolean;
  safety_reason?: string;
  episodeSeed?: number;
  characterVisualDna?: string;
  worldVisualDna?: string;
  voiceAcousticSignature?: string;
  voiceSpeechMode?: 'on_screen_lip_sync' | 'off_screen_narration' | 'instrumental';
  facelessCharacter?: boolean;
  noMusic?: boolean;
  character_bible: CharacterBible;
  world_setting?: string;
  recommendedModel: string;
  scenes: EpisodeStoryboardScene[];
}

export type StudioJobStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'canceled';

export interface StudioJobResult {
  videoPath: string;
  [key: string]: unknown;
}

export interface StudioJob {
  id: string;
  status: StudioJobStatus;
  progress?: number;
  error?: string;
  result?: StudioJobResult;
  [key: string]: unknown;
}

export interface ProjectSceneRecord {
  sceneNumber: number;
  title: string;
  idea: string;
  style: string;
  voice: string;
  mood: string;
  duration: number;
  aspectRatio: VideoAspectRatio;
  compiledPrompt: string;
  videoFileName: string;
  videoPath: string;
  createdAt: string;
  isMergedEpisode?: boolean;
  isEpisodeClip?: boolean;
  actLabel?: string;
  episodeSceneCount?: number;
}

export interface AnimationProject {
  id: string;
  user_id: string;
  title: string;
  character_bible: string | null;
  scenes: ProjectSceneRecord[];
  credits_spent: number;
  created_at: string;
  updated_at: string;
}

export type VoicePreviewPreset =
  | 'anak_ceria'
  | 'narator_dongeng'
  | 'robot_lucu'
  | 'profesor_bijak'
  | 'musik_sfx_saja';
