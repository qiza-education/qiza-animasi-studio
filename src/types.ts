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

export type AudienceTone = 'all_ages_clean' | 'kids_workshop' | 'teen_general';

export type GenreMood =
  | 'auto_vary'
  | 'komedi_absurd'
  | 'slice_of_life_cozy'
  | 'misteri_ringan'
  | 'action_cepat'
  | 'dokumenter_parodi'
  | 'plot_twist'
  | 'drama_singkat';

export type StoryArc =
  | 'auto_vary'
  | 'in_medias_res'
  | 'fail_to_twist'
  | 'pov_monolog'
  | 'silent_visual'
  | 'twist_ending';

export type AudioMode =
  | 'auto_vary'
  | 'dialog_karakter'
  | 'narator_datar'
  | 'narator_dramatis'
  | 'silent_foley';

export type MusicDirection =
  | 'auto_vary'
  | 'none_ambient'
  | 'minimal_tension'
  | 'dry_comedy_hits'
  | 'cozy_acoustic'
  | 'dynamic_switch';

export interface StoryDna {
  audience_tone: AudienceTone;
  genre_mood: GenreMood;
  story_arc: StoryArc;
  audio_mode: AudioMode;
  music_direction: MusicDirection;
}

export type CharacterBible = Record<string, unknown> | string | null;

export interface QizaStudent {
  user_id: string;
  email?: string;
  name: string;
  jenjang?: string;
  kelas?: string;
  plan?: string;
  credits: number;
  isUnlimited?: boolean;
  isAdmin?: boolean;
}

export interface SsoStatusResponse {
  authenticated: boolean;
  student?: QizaStudent;
  isAdmin?: boolean;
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
  story_dna?: StoryDna;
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
  story_dna?: StoryDna;
  scene_number?: number;
  pacing?: string;
  camera_shot?: string;
  action_beat?: string;
  emotion_shift?: string;
  dialogue_or_vo?: string;
  sfx_ambience?: string;
  music_cue?: string;
  video_prompt?: string;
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
  story_dna?: StoryDna;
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
  story_dna?: StoryDna;
}

export interface EpisodeStoryboardScene {
  sceneNumber: number;
  scene_number?: number;
  actLabel: string;
  shotType?: string;
  isContinuousFraming?: boolean;
  pacing?: string;
  camera_shot?: string;
  action_beat?: string;
  emotion_shift?: string;
  dialogue_or_vo?: string;
  sfx_ambience?: string;
  music_cue?: string;
  video_prompt?: string;
  storyboard: Storyboard;
  recommendedModel: string;
}

export interface EnhanceEpisodeResponse {
  title: string;
  safety_passed: boolean;
  safety_reason?: string;
  story_dna?: StoryDna;
  episodeSeed?: number;
  characterVisualDna?: string;
  propContinuity?: string;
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
  | 'submitting'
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
  refId?: string;
  refunded?: boolean;
  balanceAfter?: number;
  isUnlimited?: boolean;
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

export interface PersistedStudioJob {
  job_id: string;
  creator_id: string;
  project_id?: string | null;
  scene_index?: number | null;
  job_type: 'single' | 'episode_scene' | 'merge';
  status: 'submitting' | 'queued' | 'processing' | 'completed' | 'failed';
  idea?: string | null;
  title?: string | null;
  style?: string | null;
  aspect_ratio?: string | null;
  video_url?: string | null;
  error_user?: string | null;
  ref_id?: string | null;
  refunded?: boolean;
  delivered_to_project?: boolean;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export interface AdminVideoItem {
  id: string;
  job_id: string | null;
  creator_id: string;
  user_name: string;
  title: string;
  idea: string;
  style: string;
  aspect_ratio: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  video_url: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  refunded: boolean;
  credit_ledger_id: string | null;
  ref_id: string | null;
  error_internal: string | null;
  source: 'jobs' | 'projects';
}

export interface AdminBotErrorItem {
  id: string;
  ref_id: string;
  source: string;
  route: string | null;
  step: string | null;
  creator_id: string | null;
  user_name: string | null;
  job_id: string | null;
  http_status: number | null;
  code: string | null;
  error_user: string | null;
  error_internal: string | null;
  deduction_status: string | null;
  category: string | null;
  auto_retry_attempted?: boolean;
  auto_retry_count?: number;
  resolution_status: string | null;
  action_hint: string | null;
  created_at: string;
}

export type VoicePreviewPreset =
  | 'anak_ceria'
  | 'narator_dongeng'
  | 'robot_lucu'
  | 'profesor_bijak'
  | 'musik_sfx_saja';
