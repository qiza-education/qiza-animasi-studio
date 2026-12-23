/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * KEEPS & KIDS AI ANIMATION STUDIO - CENTRAL CREDIT CONFIGURATION
 * File: src/config/credits.ts
 */

import { EpisodeSceneCount, VideoDuration } from '../types';

export const CREDIT_COSTS = {
  ENHANCE_STORYBOARD: 5,
  RENDER_VIDEO_4S: 0,
  RENDER_VIDEO_6S: 0,
  RENDER_VIDEO_8S: 20,
  MERGE_SCENES: 0
} as const;

export function getRenderVideoCreditCost(_duration: VideoDuration = 8): number {
  return CREDIT_COSTS.RENDER_VIDEO_8S;
}

export function getEpisodeEstimatedCredits(
  sceneCount: EpisodeSceneCount,
  _duration: VideoDuration = 8
): number {
  return (
    CREDIT_COSTS.ENHANCE_STORYBOARD * sceneCount +
    getRenderVideoCreditCost(8) * sceneCount +
    CREDIT_COSTS.MERGE_SCENES
  );
}

export function formatCreditBadge(cost: number): string {
  return `${cost} Kredit`;
}

export function formatStudentBalance(balance: number, isUnlimited?: boolean): string {
  if (isUnlimited) {
    return 'Unlimited';
  }
  return `${balance} Kredit`;
}
