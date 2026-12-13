/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - CENTRAL CREDIT CONFIGURATION
 * File: src/config/credits.ts
 */

import { EpisodeSceneCount, VideoDuration } from '../types';

export const CREDIT_COSTS = {
  ENHANCE_STORYBOARD: 0,
  RENDER_VIDEO_4S: 0,
  RENDER_VIDEO_6S: 0,
  RENDER_VIDEO_8S: 0,
  MERGE_SCENES: 0
} as const;

export function getRenderVideoCreditCost(duration: VideoDuration): number {
  switch (duration) {
    case 4:
      return CREDIT_COSTS.RENDER_VIDEO_4S;
    case 6:
      return CREDIT_COSTS.RENDER_VIDEO_6S;
    case 8:
      return CREDIT_COSTS.RENDER_VIDEO_8S;
  }
}

export function getEpisodeEstimatedCredits(
  sceneCount: EpisodeSceneCount,
  duration: VideoDuration
): number {
  return (
    CREDIT_COSTS.ENHANCE_STORYBOARD * sceneCount +
    getRenderVideoCreditCost(duration) * sceneCount +
    CREDIT_COSTS.MERGE_SCENES
  );
}

export function formatCreditBadge(cost: number): string {
  if (cost === 0) {
    return '0 Kredit (Mode Uji)';
  }
  return `${cost} Kredit`;
}
